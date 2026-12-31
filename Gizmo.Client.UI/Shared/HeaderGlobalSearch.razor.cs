using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.JSInterop;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace Gizmo.Client.UI.Shared
{
    public partial class HeaderGlobalSearch : CustomDOMComponentBase, IAsyncDisposable
    {
        [CascadingParameter] protected GrafitLocalizationService GrafitLocalization { get; set; }

        const int DEFAULT_DELAY = 500;

        public HeaderGlobalSearch()
        {
            _deferredAction = new DeferredAction(Search);
            _delayTimeSpan = new TimeSpan(0, 0, 0, 0, _delay);
        }

        #region FIELDS

        private DeferredAction _deferredAction;
        private int _delay = DEFAULT_DELAY;
        private TimeSpan _delayTimeSpan;

        private bool _hasFocus;

        private ElementReference _inputElement;

        #endregion

        #region PROPERTIES

        [Inject]
        ILocalizationService LocalizationService { get; set; }

        [Inject]
        GlobalSearchViewService GlobalSearchService { get; set; }

        [Inject]
        GlobalSearchViewState ViewState { get; set; }

        [Parameter]
        public int MinimumCharacters { get; set; } = 0;

        protected IReadOnlyList<GlobalSearchResultViewState> ExecutableResults => ViewState.ExecutableResults?.ToList() ?? new List<GlobalSearchResultViewState>();

        protected IReadOnlyList<GlobalSearchResultViewState> ProductResults => ViewState.ProductResults?.ToList() ?? new List<GlobalSearchResultViewState>();

        protected bool HasResults => ViewState.ExecutableResults?.Any() == true || ViewState.ProductResults?.Any() == true;

        protected bool IsNothingFound => ViewState.EmptyResultTitle == LocalizationService.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_GLOBAL_SEARCH_NO_RESULTS_TITLE));

        protected int CharactersLeft => (ViewState.SearchPattern?.Length ?? 0) is var typed && typed > 0 && typed < ClientFeatures.SearchMinimum
            ? ClientFeatures.SearchMinimum - typed
            : 0;

        protected string EmptyIcon => IsNothingFound ? "ph-magnifying-glass" : "ph-cursor-text";

        protected string EmptyTitle => IsNothingFound
            ? GrafitLocalization.GetString(GrafitResourceKeys.SHELL_SEARCH_NONE_TITLE)
            : CharactersLeft > 0
                ? GrafitLocalization.GetPluralString(GrafitResourceKeys.SHELL_SEARCH_MORE, CharactersLeft)
                : GrafitLocalization.GetString(GrafitResourceKeys.SHELL_SEARCH_START_TITLE);

        protected string EmptyText => IsNothingFound
            ? GrafitLocalization.GetString(GrafitResourceKeys.SHELL_SEARCH_NONE_TEXT)
            : GrafitLocalization.GetString(GrafitResourceKeys.SHELL_SEARCH_START_TEXT, ClientFeatures.SearchMinimum);

        #endregion

        #region EVENTS

        protected async Task OnFocusHandler()
        {
            await _inputElement.FocusAsync();
        }

        protected async Task OnInputKeyDownHandler(KeyboardEventArgs args)
        {
            switch (args.Key)
            {
                case "Enter":

                    await GlobalSearchService.ProcessEnterAsync();

                    break;

                case "ArrowUp":

                    break;

                case "ArrowDown":

                    break;

                default:

                    break;
            }
        }

        protected Task OnFocusInHandler()
        {
            _hasFocus = true;

            return Task.CompletedTask;
        }

        protected Task OnFocusOutHandler()
        {
            _hasFocus = false;

            return Task.CompletedTask;
        }

        protected async Task OnInputHandler(ChangeEventArgs args)
        {
            var newValue = args?.Value as string;

            if (newValue != ViewState.SearchPattern)
            {
                await GlobalSearchService.UpdateSearchPatternAsync(newValue);
                await GlobalSearchService.OpenSearchAsync();

                if (ViewState.SearchPattern.Length == 0 || ViewState.SearchPattern.Length >= MinimumCharacters)
                {
                    _deferredAction.Defer(_delayTimeSpan);
                }
            }
        }

        private async Task Clear()
        {
            await GlobalSearchService.ClearResultsAsync();
            await GlobalSearchService.CloseSearchAsync();
        }

        #endregion

        private async Task Search()
        {
            await GlobalSearchService.SearchAsync();
        }

        #region CLASSMAPPERS

        protected override void OnInitialized()
        {
            this.SubscribeChange(ViewState);
            base.OnInitialized();
        }

        protected string CloseButtonStyleValue => new StyleMapper()
                 .If($"visibility: hidden", () => string.IsNullOrEmpty(ViewState.SearchPattern))
                 .AsString();

        #endregion

        protected override async Task OnAfterRenderAsync(bool firstRender)
        {
            await base.OnAfterRenderAsync(firstRender);

            if (firstRender)
            {
                await JsRuntime.InvokeVoidAsync("registerPopup", Ref);
                ClosePopupEventInterop = new ClosePopupEventInterop(JsRuntime);
                await ClosePopupEventInterop.SetupClosePopupEventCallback(args => ClosePopupHandler(args));
            }
        }

        public override void Dispose()
        {
            this.UnsubscribeChange(ViewState);

            ClosePopupEventInterop?.Dispose();

            base.Dispose();
        }

        private ClosePopupEventInterop ClosePopupEventInterop { get; set; }

        private async Task ClosePopupHandler(string args)
        {
            if (!_hasFocus)
            {
                if (args == Id)
                {
                    await GlobalSearchService.ClearResultsAsync();
                    await GlobalSearchService.CloseSearchAsync();
                }
            }
        }

        #region IAsyncDisposable

        public async ValueTask DisposeAsync()
        {
            await InvokeVoidAsync("unregisterPopup", Ref).ConfigureAwait(false);

            Dispose();
        }

        #endregion
    }
}
