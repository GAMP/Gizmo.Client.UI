using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Api.Models;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;
using Microsoft.Extensions.Logging;

namespace Gizmo.Client.UI.Components
{
    public partial class HomePass : ShellComponentBase
    {
        private const int QUEUE_ROWS = 3;

        private static readonly TimeSpan RELOAD_SPACING = TimeSpan.FromMinutes(1);

        private static readonly TimeSpan LOW_TIME = TimeSpan.FromMinutes(10);

        private static readonly Regex _numbers = new(@"\d+");

        private DateTime _loadedAt = DateTime.MinValue;

        [CascadingParameter] protected GrafitLocalizationService GrafitLocalization { get; set; }

        [Inject] ILogger<HomePass> Logger { get; set; }
        [Inject] UserBalanceViewState UserBalanceViewState { get; set; }
        [Inject] UsageSessionViewState UsageSessionViewState { get; set; }
        [Inject] TimeProductsViewState TimeProductsViewState { get; set; }
        [Inject] TimeProductsViewService TimeProductsViewService { get; set; }
        [Inject] CreditOptionsViewState Credit { get; set; }
        [Inject] UserOnlineDepositViewState UserOnlineDepositViewState { get; set; }
        [Inject] AssistanceRequestViewState AssistanceRequestViewState { get; set; }
        [Inject] UserMenuViewService UserMenuViewService { get; set; }
        [Inject] IClientDialogService DialogService { get; set; }

        private IReadOnlyList<TimeProductViewState> Queue => TimeProductsViewState.IsInitialized == true
            ? TimeProductsViewState.TimeProducts
                .Where(product => product.ActivationOrder.HasValue)
                .OrderBy(product => product.ActivationOrder)
                .Take(QUEUE_ROWS)
                .ToList()
            : Array.Empty<TimeProductViewState>();

        private TimeProductViewState Now => Queue.FirstOrDefault();

        private IEnumerable<TimeProductViewState> Later => Queue.Skip(1);

        private string NowName => Now?.TimeProductName ?? UsageSessionViewState.CurrentTimeProductName;

        private TimeSpan? NowSpan
        {
            get
            {
                TimeSpan? total = UserBalanceViewState.Time.HasValue ? TimeLeft.NotNegative(UserBalanceViewState.Time) : null;
                var own = HoursMinutes(Now?.RemainingTime);

                if (own is TimeSpan left && total is TimeSpan all && ReservationCut.Cutoff(UserBalanceViewState).HasValue)
                    return left < all ? left : all;

                return own ?? total;
            }
        }

        private string CutText => ReservationCut.EndsText(GrafitLocalization, UserBalanceViewState);

        private string ByBalanceText => ReservationCut.ByBalanceText(GrafitLocalization, UserBalanceViewState);

        private string NowLeft => NowSpan is TimeSpan left
            ? string.Create(CultureInfo.CurrentCulture, $"{(int)left.TotalHours}:{left.Minutes:00}")
            : null;

        private string UntilText => NowSpan is TimeSpan left && left > TimeSpan.Zero
            ? GrafitLocalization.GetString(GrafitResourceKeys.SHELL_HOME_UNTIL,
                DateTime.Now.Add(left).ToString("t", CultureInfo.CurrentCulture))
            : null;

        private string NowClass => NowSpan is TimeSpan left && left < LOW_TIME
            ? "giz-home-pass__now giz-home-pass__now--low"
            : "giz-home-pass__now";

        private bool HasPoints => UserBalanceViewState.PointsBalance > 0;

        private string PointsText => GrafitLocalization.GetPluralString(GrafitResourceKeys.SHELL_BUY_POINTS_COUNT, UserBalanceViewState.PointsBalance);

        private bool HasTimeCredit => Credit.TimeCreditType != CreditType.NoCredit && Credit.IsUserTimeCreditEnabled;

        private bool HasSalesCredit => Credit.SalesCreditType != CreditType.NoCredit;

        private bool HasCredit => HasTimeCredit || HasSalesCredit;

        private bool CreditUnlimited => (HasTimeCredit && Credit.TimeCreditType == CreditType.Unlimited)
            || (HasSalesCredit && Credit.SalesCreditType == CreditType.Unlimited);

        private string CreditLabel => GrafitLocalization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_USER_PROFILE_HEADER_CREDIT));

        private string CreditLimitText => Credit.CreditLimit.ToString("C", CultureInfo.CurrentCulture);

        private string CreditNote => CreditUnlimited ? CreditLabel : $"{CreditLabel} {CreditLimitText}";

        private bool HasDebt => UserBalanceViewState.Outstanding > 0;

        private string DebtText => GrafitLocalization.GetString(GrafitResourceKeys.SHELL_PASS_DEBT,
            UserBalanceViewState.Outstanding.ToString("C", CultureInfo.CurrentCulture));

        private bool CanTopUp => UserOnlineDepositViewState.IsEnabled;

        private bool CanCallAdmin => AssistanceRequestViewState.IsEnabled;

        private string CallAdminText => GrafitLocalization.GetString(GrafitResourceKeys.SHELL_HOME_CALL_ADMIN);

        private string CallTooltip => CanTopUp ? CallAdminText : null;

        private string CallClass => CanTopUp
            ? "giz-home-pass__call"
            : "giz-home-pass__call giz-home-pass__call--wide";

        private static TimeSpan? HoursMinutes(string text)
        {
            if (string.IsNullOrWhiteSpace(text))
                return null;

            var numbers = _numbers.Matches(text);

            return numbers.Count == 2
                ? new TimeSpan(int.Parse(numbers[0].Value, CultureInfo.InvariantCulture), int.Parse(numbers[1].Value, CultureInfo.InvariantCulture), 0)
                : null;
        }

        private void CallAdmin() => UserMenuViewService.ToggleAssistanceRequests();

        private async Task TopUp()
        {
            var dialog = await DialogService.ShowUserOnlineDepositsDialogAsync();

            if (dialog.Result == AddComponentResultCode.Opened)
                _ = await dialog.WaitForResultAsync();
        }

        private async Task LoadQueueAsync()
        {
            if (DateTime.UtcNow - _loadedAt < RELOAD_SPACING || (_loadedAt != DateTime.MinValue && !ShellActivity.IsActive))
                return;

            _loadedAt = DateTime.UtcNow;

            try
            {
                await TimeProductsViewService.LoadAsync();
            }
            catch (Exception exception)
            {
                Logger.LogError(exception, "Could not load the time products for the home pass.");
                _loadedAt = DateTime.MinValue;
            }
        }

        private void OnBalanceChanged(object sender, EventArgs e) => DispatchWorkflow(LoadQueueAsync);

        protected override async Task OnInitializedAsync()
        {
            this.SubscribeChange(UserBalanceViewState);
            this.SubscribeChange(UsageSessionViewState);
            this.SubscribeChange(TimeProductsViewState);
            this.SubscribeChange(Credit);
            this.SubscribeChange(UserOnlineDepositViewState);
            this.SubscribeChange(AssistanceRequestViewState);

            UserBalanceViewState.OnChange += OnBalanceChanged;

            await LoadQueueAsync();

            await base.OnInitializedAsync();
        }

        public override void Dispose()
        {
            UserBalanceViewState.OnChange -= OnBalanceChanged;

            this.UnsubscribeChange(AssistanceRequestViewState);
            this.UnsubscribeChange(UserOnlineDepositViewState);
            this.UnsubscribeChange(Credit);
            this.UnsubscribeChange(TimeProductsViewState);
            this.UnsubscribeChange(UsageSessionViewState);
            this.UnsubscribeChange(UserBalanceViewState);

            base.Dispose();
        }
    }
}
