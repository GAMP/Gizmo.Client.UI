using System;
using System.Reflection;

using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;

namespace Gizmo.Client.UI
{
    public static class ClientFeatures
    {
        public static bool Ladder { get; } = Has("Gizmo.Client.UI.View.States.UserLadderSummaryViewState");

        public static int SearchMinimum { get; } =
            typeof(GlobalSearchViewService).GetField("GLOBAL_SEARCH_MINIMUM_CHARACTERS", BindingFlags.NonPublic | BindingFlags.Static)?.GetRawConstantValue() as int? ?? 3;

        public static bool PaymentEvents { get; } =
            typeof(UserOnlineDepositViewState).GetProperty(nameof(UserOnlineDepositViewState.IsPaid)) is not null;

        private static readonly PropertyInfo _depositMinimum =
            typeof(UserOnlineDepositViewState).GetProperty(nameof(UserOnlineDepositViewState.MinimumAmount));

        public static decimal? DepositMinimum(UserOnlineDepositViewState state) => _depositMinimum?.GetValue(state) as decimal?;

        private static readonly PropertyInfo _sessionsKept =
            typeof(HostReservationViewState).GetProperty(nameof(HostReservationViewState.SessionEvictionDisabled));

        private static readonly PropertyInfo _reservationCutoff =
            typeof(UserBalanceViewState).GetProperty(nameof(UserBalanceViewState.ReservationCutoffTime));

        private static readonly PropertyInfo _timeWithoutReservation =
            typeof(UserBalanceViewState).GetProperty(nameof(UserBalanceViewState.TimeWithoutReservation));

        public static bool SessionsKept(HostReservationViewState state) => _sessionsKept?.GetValue(state) is true;

        public static DateTime? ReservationCutoff(UserBalanceViewState state) => _reservationCutoff?.GetValue(state) as DateTime?;

        public static TimeSpan? TimeWithoutReservation(UserBalanceViewState state) => _timeWithoutReservation?.GetValue(state) as TimeSpan?;

        private static bool Has(string typeName) => typeof(UserViewState).Assembly.GetType(typeName, throwOnError: false) is not null;
    }
}
