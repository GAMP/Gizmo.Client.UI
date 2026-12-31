using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.States;

namespace Gizmo.Client.UI
{
    public static class TimePacks
    {
        public static IEnumerable<UserProductViewState> Purchasable(HomePageViewState home,
            IEnumerable<UserProductViewState> catalogue,
            Func<UserProductViewState, bool> predicate)
        {
            if (!home.IsShopEnabled)
                return Enumerable.Empty<UserProductViewState>();

            var popularOrder = home.PopularProducts
                .Select((product, index) => (product.Id, index))
                .ToDictionary(a => a.Id, a => a.index);

            var source = catalogue.Any() ? catalogue : home.PopularProducts;

            return source
                .Where(a => !a.IsDeleted && !a.DisallowPurchase)
                .Where(predicate)
                .OrderBy(a => popularOrder.TryGetValue(a.Id, out var rank) ? rank : int.MaxValue)
                .ThenBy(a => a.DisplayOrder)
                .ThenBy(a => a.Name);
        }

        public static decimal? PerHour(UserProductViewState product) =>
            !IsPointsOnly(product) && product.UnitPrice > 0 && (product.TimeProduct?.Minutes ?? 0) >= 60
                ? product.UnitPrice / (product.TimeProduct.Minutes / 60m)
                : null;

        public static int? BestValue(IReadOnlyList<UserProductViewState> products)
        {
            var hourly = products
                .Select(a => (a.Id, PerHour: PerHour(a)))
                .Where(a => a.PerHour.HasValue)
                .OrderBy(a => a.PerHour)
                .ToList();

            return hourly.Count > 1 && hourly[0].PerHour < hourly[1].PerHour ? hourly[0].Id : null;
        }

        public static bool IsUsableNow(UserProductViewState product, DateTime now)
        {
            var availability = product.TimeProduct?.UsageAvailability;

            if (availability is null)
                return true;

            if (availability.DateRange
                && ((availability.StartDate is DateTime start && start > now) || (availability.EndDate is DateTime end && end < now)))
                return false;

            if (!availability.TimeRange)
                return true;

            var second = new TimeSpan(now.Hour, now.Minute, now.Second).TotalSeconds;

            return availability.DaysAvailable?.Any(day => day.Day == now.DayOfWeek
                && day.DayTimesAvailable != null
                && day.DayTimesAvailable.Any(time => time.StartSecond <= second && time.EndSecond > second)) == true;
        }

        public static (string Length, string Unit) Length(UserProductViewState product, GrafitLocalizationService localization)
        {
            var minutes = product.TimeProduct?.Minutes ?? 0;

            if (minutes > 0 && minutes < 60)
                return (minutes.ToString(CultureInfo.CurrentCulture), localization.GetString(GrafitResourceKeys.SHELL_PACK_UNIT_MIN));

            if (minutes >= 60)
            {
                var hours = minutes / 60m;

                return (hours.ToString(hours == decimal.Truncate(hours) ? "0" : "0.#", CultureInfo.CurrentCulture),
                    localization.GetString(GrafitResourceKeys.SHELL_PACK_UNIT_H));
            }

            return (null, string.Empty);
        }

        public static bool IsPointsOnly(UserProductViewState product) =>
            product.UnitPrice == 0 && (product.UnitPointsPrice ?? 0) > 0;

        public static string ShortMoney(decimal amount) =>
            amount.ToString(amount == decimal.Truncate(amount) ? "C0" : "C", CultureInfo.CurrentCulture);

        public static string PointsPrice(UserProductViewState product) =>
            product.UnitPointsPrice.GetValueOrDefault().ToString("N0", CultureInfo.CurrentCulture);
    }
}
