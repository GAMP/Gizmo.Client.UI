using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Gizmo.Client.Options;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.UI.Services;
using Gizmo.UI.View.States;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.JSInterop;

namespace Gizmo.Client.UI.Components
{
    public partial class NotificationsHost : ShellComponentBase, IAsyncDisposable
    {
        private enum NotificationsAnimations
        {
            None,
            WindowSlideIn,
            WindowSlideOut,
            ItemSlideIn,
            ItemSlideOut
        }

        #region Fields

        private float _lastItemHeight;
        private System.Drawing.Size _componentSize = new System.Drawing.Size();
        private float _fontSize = 10;
        private bool _isTemp;
        private bool _hidden = true;
        private bool _shouldRender;
        private NotificationsAnimations _currentAnimation = NotificationsAnimations.None;
        private bool _slideIn = false;
        private bool _slideOut = false;
        private int _newlyAddedItemId = -1;
        private int _slideInItemId = -1;
        private int _slideOutItemId = -1;
        private List<int> _dismissAllItems = new List<int>();
        private List<int> _newItems = new List<int>();
        private List<int> _removedItems = new List<int>();
        private readonly SemaphoreSlim _animationLock = new(1);
        private AnimationEventInterop? _animationEventInterop;

        private bool _expanded;
        private TaskCompletionSource? _rendered;
        private static readonly TimeSpan _renderTimeout = TimeSpan.FromMilliseconds(500);

        private bool _slideInComplete = false;
        private bool _slideOutComplete = false;

        //upper bound for waiting on a window slide animation to report completion via the animationend interop.
        //the window slide animation runs for 1s, this allows a generous margin before proceeding without the event
        //so a missed animationend (render gated out, element recreated, event lost) cannot hang the animation lock.
        private static readonly TimeSpan _slideAnimationTimeout = TimeSpan.FromSeconds(2);

        private List<INotificationController> _visible = new List<INotificationController>();

        #endregion

        #region Injects

        [Inject]
        private IOptionsMonitor<ClientInterfaceOptions> ClientInterfaceOptions { get; set; }

        [Inject]
        private ILogger<NotificationsHost> Logger { get; set; } = null!;

        [Inject]
        private ILocalizationService LocalizationService { get; set; } = null!;

        [Inject]
        private NotificationsHostViewState ViewState { get; set; } = null!;

        [Inject]
        private INotificationsService NotificationsService { get; set; } = null!;

        protected GrafitLocalizationService GrafitLocalization { get; private set; }

        #endregion

        #region Methods

        private Task Rerender()
        {
            _shouldRender = true;
            return InvokeAsync(StateHasChanged);
        }

        private async Task RerenderAndWait()
        {
            var rendered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _rendered = rendered;
            await Rerender();
            await Task.WhenAny(rendered.Task, Task.Delay(_renderTimeout));
            _rendered = null;
        }

        /// <summary>
        /// Waits until the specified animation completion predicate is satisfied or the timeout elapses.
        /// </summary>
        /// <param name="isComplete">Predicate reporting whether the animation completion event has been received.</param>
        /// <param name="animationName">Animation name, used for diagnostics when the wait times out.</param>
        /// <remarks>
        /// Completion is normally signalled by the animationend interop (see AnimationHandler). This wait is bounded so
        /// a missed completion event (render gated out, element recreated, event lost) cannot hang the caller and, in
        /// turn, hold the animation lock indefinitely which would stop all further notifications from rendering.
        /// </remarks>
        private async Task WaitForAnimationComplete(Func<bool> isComplete, string animationName)
        {
            var elapsed = TimeSpan.Zero;
            var interval = TimeSpan.FromMilliseconds(100);

            while (!isComplete())
            {
                if (elapsed >= _slideAnimationTimeout)
                {
                    Logger.LogWarning($"NotificationsMessage: timed out waiting for '{animationName}' completion, proceeding. {this.ToString()}");
                    return;
                }

                await Task.Delay(interval);
                elapsed += interval;
            }
        }

        private async Task SlideWindowIn()
        {
            await SetNotificationsContainerHeight();

            _hidden = false;
            _slideIn = true;

            Logger.LogDebug($"NotificationsMessage: SlideWindowIn {this.ToString()}");

            _slideInComplete = false;

            await Rerender();

            await WaitForAnimationComplete(() => _slideInComplete, "notifications-slide-in-anim");

            _slideIn = false;
        }

        private async Task SlideWindowOut()
        {
            _slideOut = true;

            _slideOutComplete = false;

            await Rerender();

            await WaitForAnimationComplete(() => _slideOutComplete, "notifications-slide-out-anim");

            _slideOut = false;
            _hidden = true;
        }

        private async Task SlideItemIn(int item)
        {
            _slideInItemId = item;
            await Rerender();
            await Task.Delay(500);
            _slideInItemId = -1;
        }

        private async Task SlideItemOut(int item)
        {
            _slideOutItemId = item;
            await Rerender();
            await Task.Delay(500);
            _slideOutItemId = -1;
        }

        private async Task<BoundingClientRect> GetElementSize()
        {
            return await JsInvokeAsync<BoundingClientRect>("getElementBoundingClientRect", Ref);
        }

        private async Task RequestMeasuredSize()
        {
            var size = await GetElementSize();
            size.Height += _fontSize * 2;
            _componentSize.Width = (int)size.Width;
            _componentSize.Height = (int)size.Height;
            NotificationsService.RequestNotificationHostSize(_componentSize);
        }

        private int NewestId => _visible.Count == 0 ? -1 : _visible.Max(a => a.Identifier);

        private bool IsFolded => !_expanded && _visible.Count > 1;

        protected string FoldText => _expanded
            ? GrafitLocalization.GetString(GrafitResourceKeys.SHELL_NOTIFICATIONS_FOLD)
            : GrafitLocalization.GetString(GrafitResourceKeys.SHELL_NOTIFICATIONS_MORE, _visible.Count - 1);

        protected string FoldIcon => _expanded ? "ph-bold ph-caret-up" : "ph-bold ph-caret-down";

        protected string WrapperClass(INotificationController controller)
        {
            var id = controller.Identifier;

            var state = _newlyAddedItemId == id ? "tmp"
                : _slideInItemId == id ? "slide-in"
                : _slideOutItemId == id ? "slide-out"
                : string.Empty;

            var folded = IsFolded && id != NewestId && id != _newlyAddedItemId
                ? "giz-notification-wrapper--folded"
                : string.Empty;

            return $"giz-notification-wrapper {state} {folded}".Trim();
        }

        private async Task ToggleFold()
        {
            if (!await _animationLock.WaitAsync(TimeSpan.FromSeconds(5)))
                return;

            try
            {
                _expanded = !_expanded;
                await RerenderAndWait();
                await RequestMeasuredSize();
            }
            finally
            {
                _animationLock.Release();
            }
        }

        private async Task SetNotificationsContainerHeight()
        {
            await JsInvokeAsync<float>("setNotificationsContainerHeight", @Ref);
        }

        private async Task SetNotificationHeight(int item)
        {
            _lastItemHeight = await JsInvokeAsync<float>("setNotificationHeight", item);
        }

        private async Task UpdateUI()
        {
            if (await _animationLock.WaitAsync(TimeSpan.FromMinutes(1)))
            {
                try
                {
                    var snapShot = ViewState.Visible.ToList();

                    //With dismiss all button we will get OnChange event for every item that was in the list.
                    //We have to ignore these items, but render the new items.
                    if (_dismissAllItems.Count > 0)
                    {
                        //Get all ids in the snapshot.
                        var snapShotIds = snapShot.Select(a => a.Identifier).ToList();
                        //Get ids that was in the dismiss list but not in the snapshot.
                        var removedItems = _dismissAllItems.Where(a => !snapShotIds.Contains(a)).ToList();
                        //Remove these items from the dismiss list.
                        _dismissAllItems.RemoveAll(a => removedItems.Contains(a));
                        //Check if there are new items.
                        var addedItems = snapShot.Where(a => !_dismissAllItems.Contains(a.Identifier)).ToList();
                        if (addedItems.Count == 0)
                        {
                            //If no new items found then do nothing.
                            return;
                        }
                        else
                        {
                            //Else keep in the snapshot only the new items and continue with render.
                            snapShot = addedItems;
                        }
                    }

                    _newItems.Clear();
                    _removedItems.Clear();

                    if (_visible.Count == 0)
                    {
                        if (snapShot.Count() > 0)
                        {
                            //First render after window shown.
                            _visible = snapShot;

                            //Render invisible to get height.
                            _isTemp = true;
                            await Rerender();
                            var size = await GetElementSize();
                            size.Height += _fontSize * 2;
                            _componentSize.Width = (int)size.Width;
                            _componentSize.Height = (int)size.Height;
                            Logger.LogDebug($"NotificationsMessage: Height {_componentSize.Height.ToString()}");
                            NotificationsService.RequestNotificationHostSize(_componentSize);
                            _isTemp = false;

                            foreach (var item in snapShot)
                            {
                                NotificationsService.TryResetTimeout(item.Identifier);
                            }

                            //Render visible to show window slide in animation.
                            _currentAnimation = NotificationsAnimations.WindowSlideIn;
                            await SlideWindowIn();
                            _currentAnimation = NotificationsAnimations.None;
                        }
                        else
                        {
                            Logger.LogError($"NotificationsMessage: Error: 0 items {this.ToString()}");
                        }
                    }
                    else
                    {
                        if (snapShot.Count() > 0)
                        {
                            foreach (var item in snapShot)
                            {
                                if (!_visible.Contains(item))
                                    _newItems.Add(item.Identifier);
                            }

                            foreach (var item in _visible)
                            {
                                if (!snapShot.Contains(item))
                                    _removedItems.Add(item.Identifier);
                            }

                            foreach (var item in _removedItems)
                            {
                                _currentAnimation = NotificationsAnimations.ItemSlideOut;

                                await SetNotificationHeight(item);

                                await SlideItemOut(item);
                                _currentAnimation = NotificationsAnimations.None;
                            }

                            var size = await GetElementSize();
                            size.Height += _fontSize * 2;
                            _componentSize.Width = (int)size.Width;
                            _componentSize.Height = (int)size.Height;
                            Logger.LogDebug($"NotificationsMessage: Height {_componentSize.Height.ToString()}");
                            NotificationsService.RequestNotificationHostSize(_componentSize);

                            foreach (var item in _newItems)
                            {
                                //We need to add the item to the DOM first.
                                //TODO: C ADD ITEM IN THE RIGHT POSITION?
                                _newlyAddedItemId = item;
                                var newlyAddedItem = snapShot.Where(a => a.Identifier == _newlyAddedItemId).FirstOrDefault();
                                if (newlyAddedItem != null)
                                {
                                    var index = snapShot.IndexOf(newlyAddedItem);
                                    if (index >= 0)
                                    {
                                        _visible.Insert(index, newlyAddedItem);
                                    }
                                    else
                                    {
                                        //TODO: A ERROR
                                    }
                                }
                                else
                                {
                                    //TODO: A ERROR
                                }
                                await Rerender();
                                _newlyAddedItemId = -1;

                                _currentAnimation = NotificationsAnimations.ItemSlideIn;

                                await SetNotificationHeight(item);
                                _componentSize.Height += (int)_lastItemHeight;
                                Logger.LogDebug($"NotificationsMessage: Height {_componentSize.Height.ToString()}");
                                NotificationsService.RequestNotificationHostSize(_componentSize);

                                await SlideItemIn(item);
                                _currentAnimation = NotificationsAnimations.None;

                                await RequestMeasuredSize();

                                NotificationsService.TryResetTimeout(item);
                            }
                        }
                        else
                        {
                            //the snapshot for this invocation is empty, but notifications changes are raised per item and
                            //serialized behind the animation lock, so this snapshot can be stale by the time we run.
                            //re-check the live service state and only slide the whole window out when nothing is showing,
                            //otherwise a newer queued update will reconcile against the current state.
                            if (NotificationsService.GetVisible().Any())
                                return;

                            await SlideWindowOut();
                        }

                        _visible = snapShot;

                        if (_visible.Count <= 1)
                            _expanded = false;

                        await Rerender();
                    }
                }
                catch
                {
                    throw;
                }
                finally
                {
                    _animationLock.Release();
                }
            }
            else
            {
                Logger.LogError($"NotificationsMessage: Error: _animationLock not available {this.ToString()}");
            }
        }

        public async Task UpdateItem(int identifier)
        {
        }

        #endregion

        #region Handlers

        private Task OnMouseOverHandler(MouseEventArgs args)
        {
            NotificationsService.SuspendTimeOutAll();
            return Task.CompletedTask;
        }

        private Task OnMouseOutHandler(MouseEventArgs args)
        {
            NotificationsService.ResumeTimeOutAll();
            return Task.CompletedTask;
        }

        private async Task CloseNotifications()
        {
            if (await _animationLock.WaitAsync(TimeSpan.FromMinutes(1)))
            {
                try
                {
                    _dismissAllItems = _visible.Select(a => a.Identifier).ToList();
                    NotificationsService.DismissAll();

                    await SlideWindowOut();

                    _visible.Clear();
                    await Rerender();
                }
                finally
                {
                    _animationLock.Release();
                }
            }
        }

        private void ViewState_OnChange(object sender, System.EventArgs e)
        {
            Logger.LogDebug($"NotificationsMessage: ViewState_OnChange {this.ToString()}");

            DispatchWorkflow(async () =>
            {
                try
                {
                    await UpdateUI();
                }
                catch (Exception ex)
                {
                    Logger.LogError(ex, "NotificationsMessage: notification update failed.");
                }
            });
        }

        private Task AnimationHandler(AnimationEventArgs args)
        {
            //args.Id is the host component Id or the item Identifier.
            if (args.Id == Id)
            {
                Logger.LogDebug($"Notification host animation {args.AnimationName} state changed, new stat {args.AnimationState}");

                if (args.AnimationName == "notifications-slide-in-anim")
                {
                    if (args.AnimationState == AnimationStates.End)
                    {
                        _slideInComplete = true;
                    }
                }
                else if (args.AnimationName == "notifications-slide-out-anim")
                {
                    if (args.AnimationState == AnimationStates.End)
                    {
                        _slideOutComplete = true;
                    }
                }
            }

            return Task.CompletedTask;
        }

        #endregion

        #region Overrides

        protected override bool ShouldRender()
        {
            return _shouldRender;
        }

        private int _retriesCounter = 0;
        private int _logErrorCounter = 0;

        protected override async Task OnAfterRenderAsync(bool firstRender)
        {
            if (firstRender)
            {
                bool done = false;

                do
                {
                    _retriesCounter += 1;

                    try
                    {
                        _fontSize = await JsInvokeAsync<float>("getFontSize");

                        await JsRuntime.InvokeVoidAsync("registerAnimatedComponent", Ref);
                        _animationEventInterop = new AnimationEventInterop(JsRuntime);
                        await _animationEventInterop.SetupAnimationEventCallback(args => AnimationHandler(args));

                        await UpdateUI();

                        if (_retriesCounter > 1)
                        {
                            Logger.LogDebug($"NotificationsMessage: retries: {_retriesCounter}");
                        }

                        if (_logErrorCounter > 0)
                        {
                            Logger.LogDebug($"NotificationsMessage: logging errors: {_logErrorCounter}");
                        }

                        done = true;
                    }
                    catch (Exception ex)
                    {
                        Logger.LogError($"NotificationsMessage: {ex.Message}");
                        await Task.Delay(100);
                    }
                } while (!done);

                ViewState.OnChange += ViewState_OnChange;

                await ApplyAccentAsync();
            }
            else
            {
                _shouldRender = false;
                _rendered?.TrySetResult();
            }

            await base.OnAfterRenderAsync(firstRender);
        }

        public override string ToString()
        {
            return base.ToString() + $" Current animation: {_currentAnimation.ToString()} Items: {_visible.Count} _isTemp: {_isTemp} _hidden: {_hidden}";
        }

        protected override async Task OnInitializedAsync()
        {
            GrafitLocalization = new GrafitLocalizationService(LocalizationService);

            Services.ShellTheme.Changed += OnAccentChanged;

            await base.OnInitializedAsync();
        }

        private void OnAccentChanged() => DispatchWorkflow(ApplyAccentAsync);

        private async Task ApplyAccentAsync()
        {
            var accent = Services.ShellTheme.Accent;

            if (string.IsNullOrEmpty(accent))
                return;

            try
            {
                await JsRuntime.InvokeVoidAsync("grafitTheme.set", accent);
            }
            catch (Exception exception) when (exception is JSException or InvalidOperationException)
            {
            }
        }

        #endregion

        #region IAsyncDisposable

        public async ValueTask DisposeAsync()
        {
            Logger.LogDebug($"NotificationsMessage: DisposeAsync {this.ToString()}");

            ViewState.OnChange -= ViewState_OnChange;
            Services.ShellTheme.Changed -= OnAccentChanged;

            try
            {
                await InvokeVoidAsync("unregisterAnimatedComponent", Ref).ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                Logger.LogError(ex, "exception unregisterAnimatedComponent");
            }

            if (_animationEventInterop != null)
            {
                await _animationEventInterop.DisposeAsync();
                _animationEventInterop = null;
            }

            Dispose();
        }

        #endregion

        #region ClassMappers

        protected string ClassName => new ClassMapper()
                .Add("giz-notifications")
                .If("slide-in", () => _slideIn)
                .If("slide-out", () => _slideOut)
                .If("prerender", () => _isTemp || _hidden)
                .If("giz-notifications--folded", () => IsFolded)
                .AsString();

        #endregion
    }
}
