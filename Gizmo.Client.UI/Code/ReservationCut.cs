using System;
using System.Globalization;

using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.States;

namespace Gizmo.Client.UI
{
    public static class ReservationCut
    {
        public static DateTime? Cutoff(UserBalanceViewState balance) => ClientFeatures.ReservationCutoff(balance);

        public static string EndsText(GrafitLocalizationService localization, UserBalanceViewState balance) =>
            Cutoff(balance) is DateTime cutoff
                ? localization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_USER_BALANCE_RESERVATION_CUTOFF_MESSAGE),
                    cutoff.ToLocalTime().ToString("t", CultureInfo.CurrentCulture))
                : null;

        public static string ByBalanceText(GrafitLocalizationService localization, UserBalanceViewState balance) =>
            Cutoff(balance).HasValue && ClientFeatures.TimeWithoutReservation(balance) is TimeSpan time
                ? localization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_USER_BALANCE_TIME_WITHOUT_RESERVATION),
                    string.Create(CultureInfo.CurrentCulture, $"{(int)time.TotalHours}:{time.Minutes:00}"))
                : null;
    }
}
