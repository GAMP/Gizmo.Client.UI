using System.Linq;
using System.Collections.Generic;
using System;
using System.Globalization;
using System.Threading.Tasks;

using Gizmo.Client.Options;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;

using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Routing;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.JSInterop;

namespace Gizmo.Client.UI.Shared
{
    public partial class _Layout : LayoutComponentBase, IDisposable
    {
        #region PROPERTIES

        [Inject]
        IOptionsMonitor<ClientInterfaceOptions> ClientInterfaceOptions { get; set; }

        [Inject]
        IJSRuntime JsRuntime { get; set; }

        [Inject]
        NavigationManager NavigationManager { get; set; }

        [Inject]
        ILocalizationService LocalizationService { get; set; }

        [Inject]
        WallpaperViewState WallpaperViewState { get; set; }

        [Inject]
        HostOutOfOrderViewState HostOutOfOrderViewState { get; set; }

        [Inject]
        UserMenuViewService UserMenuViewService { get; set; }

        [Inject]
        UserBalanceViewState UserBalanceViewState { get; set; }

        [Inject]
        UserViewState UserViewState { get; set; }

        [Inject]
        ILogger<_Layout> Logger { get; set; }

        [CascadingParameter]
        GrafitLocalizationService GrafitLocalization { get; set; }

        private bool HasClubWallpaper => !string.IsNullOrEmpty(ClientInterfaceOptions.CurrentValue.Background);

        private bool HasTimeLimit => UserBalanceViewState.Time.HasValue;

        private bool IsTimeCut => ReservationCut.Cutoff(UserBalanceViewState).HasValue;

        private string TimeClass => IsTimeCut ? "giz-top-bar__time giz-top-bar__time--cut" : "giz-top-bar__time";

        private string TimeIcon => IsTimeCut ? "ph-bold ph-calendar-x giz-ph-icon" : "ph-bold ph-clock giz-ph-icon";

        private string TimeCutText => IsTimeCut
            ? string.Join(Environment.NewLine, new[]
                {
                    ReservationCut.EndsText(GrafitLocalization, UserBalanceViewState),
                    ReservationCut.ByBalanceText(GrafitLocalization, UserBalanceViewState),
                }.Where(line => !string.IsNullOrEmpty(line)))
            : null;

        private string TimeLeftText
        {
            get
            {
                if (!UserBalanceViewState.Time.HasValue)
                    return string.Empty;

                var time = TimeLeft.NotNegative(UserBalanceViewState.Time);
                var hours = TimeUnitAbbreviation(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PRODUCT_TIME_EXPIRATION_HOUR_ABBREVIATED));
                var minutes = TimeUnitAbbreviation(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PRODUCT_TIME_EXPIRATION_MINUTE_ABBREVIATED));

                return $"{(int)time.TotalHours}{hours} {time.Minutes:00}{minutes}";
            }
        }

        private string PointsText => UserBalanceViewState.PointsBalance.ToString("N0", CultureInfo.CurrentCulture);

        private string BalanceText => UserBalanceViewState.Balance.ToString("C", CultureInfo.CurrentCulture);

        private string RootClass => "giz-root"
            + (_figuresHidden ? " giz-root--figures-hidden" : _figuresToggled ? " giz-root--figures-revealed" : string.Empty)
            + (_figuresTurning ? " giz-root--figures-turning" : string.Empty)
            + (_stage == AssemblyStage.Revealing ? " giz-root--assembling" : string.Empty)
            + (_resumed ? " giz-root--resumed" : string.Empty)
            + (_steady ? " giz-root--steady" : string.Empty);

        private string HudClass => _figuresHidden
            ? "giz-top-bar__hud giz-top-bar__hud--hidden"
            : _figuresToggled ? "giz-top-bar__hud giz-top-bar__hud--revealed" : "giz-top-bar__hud";

        private bool ShowBoot => _stage != AssemblyStage.Done;

        private bool HasUserName => !string.IsNullOrWhiteSpace(UserViewState.Username);

        private static readonly string[] BootLineKeys =
        {
            GrafitResourceKeys.SHELL_BOOT_LINE_MONITOR,
            GrafitResourceKeys.SHELL_BOOT_LINE_APPS,
            GrafitResourceKeys.SHELL_BOOT_LINE_GAMES,
            GrafitResourceKeys.SHELL_BOOT_LINE_GPU,
            GrafitResourceKeys.SHELL_BOOT_LINE_BAR,
            GrafitResourceKeys.SHELL_BOOT_LINE_TILES
        };

        private IEnumerable<string> BootLines => BootLineKeys.Select(GrafitLocalization.GetString);

        private string BootClass => _stage == AssemblyStage.Revealing ? "giz-boot giz-boot--leaving" : "giz-boot";

        private string HudTitle => _figuresHidden
            ? LocalizationService.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_MENU_BALANCE_IS_HIDDEN))
            : null;

        private string FiguresToggleLabel =>
            GrafitLocalization.GetString(_figuresHidden ? GrafitResourceKeys.SHELL_BALANCE_SHOW : GrafitResourceKeys.SHELL_BALANCE_HIDE);

        private string FiguresToggleIcon => _figuresHidden ? "ph-eye" : "ph-eye-slash";

        #endregion

        #region FIELDS

        private bool _playTransition;
        private readonly ProgressLoading _progress = new();
        private bool _figuresHidden;
        private bool _figuresToggled;
        private bool _figuresTurning;
        private int _figuresTurn;
        private string _location;
        private bool _steady;
        private readonly ShellAssembly _assembly = new();
        private AssemblyStage _stage = AssemblyStage.Loading;

        private bool _resumed;

        [CascadingParameter] protected ShellIntro Intro { get; set; }

        private enum AssemblyStage { Loading, Revealing, Done }

        private static readonly TimeSpan BootShortest = TimeSpan.FromMilliseconds(900);
        private static readonly TimeSpan BootLongest = TimeSpan.FromSeconds(4);
        private static readonly TimeSpan AssemblyLength = TimeSpan.FromMilliseconds(1300);
        private static readonly TimeSpan FiguresTurnLength = TimeSpan.FromMilliseconds(700);

        #endregion

        #region METHODS

        private async Task ToggleFigures()
        {
            _figuresHidden = !_figuresHidden;
            _figuresToggled = true;
            _figuresTurning = true;

            var turn = ++_figuresTurn;

            await Task.Delay(FiguresTurnLength);

            if (turn == _figuresTurn)
                _figuresTurning = false;
        }

        private string LocationOf(string uri)
        {
            var location = NavigationManager.ToBaseRelativePath(uri);
            var hash = location.IndexOf('#');

            return hash < 0 ? location : location[..hash];
        }

        private static string PathOf(string location)
        {
            var query = location.IndexOf('?');

            return query < 0 ? location : location[..query];
        }

        private static string SectionOf(string path)
        {
            var slash = path.IndexOf('/');

            return slash < 0 ? path : path[..slash];
        }

        private static bool IsAccountPath(string path) =>
            string.Equals(SectionOf(path), ClientRoutes.UserProfileRoute.TrimStart('/'), StringComparison.OrdinalIgnoreCase);

        private static bool IsWithinAccount(string from, string to)
        {
            if (from is null)
                return false;

            var fromPath = PathOf(from);
            var toPath = PathOf(to);

            return !string.Equals(fromPath, toPath, StringComparison.OrdinalIgnoreCase)
                && IsAccountPath(fromPath)
                && IsAccountPath(toPath);
        }

        private async Task AssembleAsync()
        {
            try
            {
                var released = Task.WhenAny(_assembly.WhenReleasedAsync(), Task.Delay(BootLongest));
                await Task.WhenAll(Task.Delay(BootShortest), released);

                _stage = AssemblyStage.Revealing;
                Intro?.MarkPlayed();
                await InvokeAsync(StateHasChanged);

                await Task.Delay(AssemblyLength);
            }
            catch (Exception exception)
            {
                Logger.LogError(exception, "The shell's assembly after sign-in failed.");
            }

            _stage = AssemblyStage.Done;
            await InvokeAsync(StateHasChanged);
        }

        private string TimeUnitAbbreviation(string resourceKey) =>
            LocalizationService.GetString(resourceKey)?.TrimEnd('.', ' ') ?? string.Empty;

        private async Task OnMainClick(MouseEventArgs e)
        {
            await JsRuntime.InvokeVoidAsync("closeOpenPopups", e);
        }

        private void OnLocationChanged(object sender, LocationChangedEventArgs e)
        {
            var from = _location;
            _location = LocationOf(e.Location);

            if (string.Equals(from, _location, StringComparison.OrdinalIgnoreCase))
                return;

            _resumed = false;
            _steady = IsWithinAccount(from, _location);
            _playTransition = !_steady;
            _ = InvokeAsync(StateHasChanged);
        }

        #endregion

        #region OVERRIDES

        protected override async Task OnInitializedAsync()
        {
            if (Intro?.Played == true)
            {
                _stage = AssemblyStage.Done;
                _resumed = true;
            }

            _location = LocationOf(NavigationManager.Uri);
            NavigationManager.LocationChanged += OnLocationChanged;

            this.SubscribeChange(HostOutOfOrderViewState);
            this.SubscribeChange(UserBalanceViewState);
            this.SubscribeChange(UserViewState);

            await base.OnInitializedAsync();
        }

        protected override async Task OnAfterRenderAsync(bool firstRender)
        {
            if (firstRender && !_resumed)
                _ = AssembleAsync();

            if ((firstRender && !_resumed) || _playTransition)
            {
                _playTransition = false;
                await JsRuntime.InvokeVoidAsync("restartPageTransition");
            }

            await base.OnAfterRenderAsync(firstRender);
        }

        public void Dispose()
        {
            NavigationManager.LocationChanged -= OnLocationChanged;

            this.UnsubscribeChange(HostOutOfOrderViewState);
            this.UnsubscribeChange(UserBalanceViewState);
            this.UnsubscribeChange(UserViewState);
        }

        #endregion
    }
}
