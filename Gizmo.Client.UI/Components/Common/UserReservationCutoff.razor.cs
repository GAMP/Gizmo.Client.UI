using System;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Components
{
    /// <summary>
    /// The written-out notice that a reservation on this computer will end the user's session, and when.
    /// </summary>
    /// <remarks>
    /// Used as the content of the hover card on the clock in the header and as a line under the time on the
    /// profile page. It reads the user's balance state by itself, so both places say the same.
    /// </remarks>
    public partial class UserReservationCutoff : CustomDOMComponentBase
    {
        /// <summary>
        /// The minute within which the server calls a time cut by a reservation although the balance ends it.
        /// </summary>
        private const double TIME_WITHOUT_RESERVATION_SLACK_SECONDS = 60;

        [Inject]
        ILocalizationService LocalizationService { get; set; }

        [Inject]
        UserBalanceViewState ViewState { get; set; }

        /// <summary>
        /// The sentence that says when the session will be ended, in the computer's local time.
        /// </summary>
        private string GetMessage()
        {
            if (!ViewState.ReservationCutoffTime.HasValue)
                return string.Empty;

            //the value is UTC by contract; a kind lost on the way is no reason to show a wrong hour
            var cutoffTimeUtc = ViewState.ReservationCutoffTime.Value.Kind == DateTimeKind.Unspecified
                ? DateTime.SpecifyKind(ViewState.ReservationCutoffTime.Value, DateTimeKind.Utc)
                : ViewState.ReservationCutoffTime.Value;

            var cutoffTime = cutoffTimeUtc.ToLocalTime();

            //a cut later today reads better without its date
            var time = cutoffTime.Date == DateTime.Now.Date ? cutoffTime.ToShortTimeString() : cutoffTime.ToString("g");

            return LocalizationService.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_USER_BALANCE_RESERVATION_CUTOFF_MESSAGE), time);
        }

        /// <summary>
        /// Whether the time by balance adds anything to the time the user is shown.
        /// </summary>
        /// <remarks>
        /// The server marks a time as cut when it reaches to within a minute of the cut, so a balance that runs out
        /// just before it carries a time by balance that is no more than the time already shown. The line is drawn
        /// only when it is more than that minute above the shown time, or unlimited beside a limited one.
        /// </remarks>
        private bool IsTimeWithoutReservationShown()
        {
            if (!ViewState.ReservationCutoffTime.HasValue || !ViewState.Time.HasValue)
                return false;

            return !ViewState.TimeWithoutReservation.HasValue
                || ViewState.TimeWithoutReservation.Value.TotalSeconds > ViewState.Time.Value.TotalSeconds + TIME_WITHOUT_RESERVATION_SLACK_SECONDS;
        }

        /// <summary>
        /// The line that says what the time would be by the balance, written the way the header writes the time.
        /// </summary>
        private string GetTimeWithoutReservationText()
        {
            var time = ViewState.TimeWithoutReservation.HasValue
                ? $"{(int)ViewState.TimeWithoutReservation.Value.TotalHours}:{ViewState.TimeWithoutReservation.Value:mm}"
                : "∞";

            return LocalizationService.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_USER_BALANCE_TIME_WITHOUT_RESERVATION), time);
        }

        protected override void OnInitialized()
        {
            this.SubscribeChange(ViewState);

            base.OnInitialized();
        }

        public override void Dispose()
        {
            this.UnsubscribeChange(ViewState);

            base.Dispose();
        }
    }
}
