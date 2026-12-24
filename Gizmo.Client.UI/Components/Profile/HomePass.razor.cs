using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Components
{
    public partial class HomePass : ShellComponentBase
    {
        private const double DIAL_HOURS = 12;

        private static readonly TimeSpan LOW_TIME = TimeSpan.FromMinutes(10);

        private static readonly IReadOnlyList<string> _ticks = Enumerable.Range(0, (int)DIAL_HOURS)
            .Select(hour => string.Create(CultureInfo.InvariantCulture, $"--giz-pass-tick: {hour * 360 / DIAL_HOURS}deg"))
            .ToList();

        [CascadingParameter] protected GrafitLocalizationService GrafitLocalization { get; set; }

        [Inject] UserViewState UserViewState { get; set; }
        [Inject] UserBalanceViewState UserBalanceViewState { get; set; }
        [Inject] UsageSessionViewState UsageSessionViewState { get; set; }
        [Inject] UserOnlineDepositViewState UserOnlineDepositViewState { get; set; }
        [Inject] AssistanceRequestViewState AssistanceRequestViewState { get; set; }
        [Inject] UserMenuViewService UserMenuViewService { get; set; }
        [Inject] IClientDialogService DialogService { get; set; }

        private IReadOnlyList<string> Ticks => _ticks;

        private string Nick => UserViewState.Username ?? string.Empty;

        private string UsageName => UsageSessionViewState.CurrentTimeProductName;

        private string BalanceText => UserBalanceViewState.Balance.ToString("C", CultureInfo.CurrentCulture);

        private bool HasTimeLimit => UserBalanceViewState.Time.HasValue;

        private TimeSpan Left => TimeLeft.NotNegative(UserBalanceViewState.Time);

        private string TimeText => string.Create(CultureInfo.CurrentCulture, $"{(int)Left.TotalHours}:{Left.Minutes:00}");

        private string UntilText => HasTimeLimit && Left > TimeSpan.Zero
            ? GrafitLocalization.GetString(GrafitResourceKeys.SHELL_HOME_UNTIL,
                DateTime.Now.Add(Left).ToString("t", CultureInfo.CurrentCulture))
            : null;

        private string PassClass => HasTimeLimit && Left < LOW_TIME
            ? "giz-home-pass giz-home-pass--low"
            : "giz-home-pass";

        private string DialStyle
        {
            get
            {
                var now = DateTime.Now;
                var from = HasTimeLimit ? (now.Hour % DIAL_HOURS + now.Minute / 60d) / DIAL_HOURS : 0;
                var span = HasTimeLimit ? Math.Min(Left.TotalHours / DIAL_HOURS, 1) : 1;

                return string.Create(CultureInfo.InvariantCulture, $"--giz-pass-from: {from:0.####}; --giz-pass-span: {span:0.####}");
            }
        }

        private bool CanTopUp => UserOnlineDepositViewState.IsEnabled;

        private bool CanCallAdmin => AssistanceRequestViewState.IsEnabled;

        private string CallAdminText => GrafitLocalization.GetString(GrafitResourceKeys.SHELL_HOME_CALL_ADMIN);

        private string CallTooltip => CanTopUp ? CallAdminText : null;

        private string CallClass => CanTopUp
            ? "giz-home-pass__call"
            : "giz-home-pass__call giz-home-pass__call--wide";

        private void CallAdmin() => UserMenuViewService.ToggleAssistanceRequests();

        private async Task TopUp()
        {
            var dialog = await DialogService.ShowUserOnlineDepositsDialogAsync();

            if (dialog.Result == AddComponentResultCode.Opened)
                _ = await dialog.WaitForResultAsync();
        }

        protected override void OnInitialized()
        {
            this.SubscribeChange(UserViewState);
            this.SubscribeChange(UserBalanceViewState);
            this.SubscribeChange(UsageSessionViewState);
            this.SubscribeChange(UserOnlineDepositViewState);
            this.SubscribeChange(AssistanceRequestViewState);

            base.OnInitialized();
        }

        public override void Dispose()
        {
            this.UnsubscribeChange(AssistanceRequestViewState);
            this.UnsubscribeChange(UserOnlineDepositViewState);
            this.UnsubscribeChange(UsageSessionViewState);
            this.UnsubscribeChange(UserBalanceViewState);
            this.UnsubscribeChange(UserViewState);

            base.Dispose();
        }
    }
}
