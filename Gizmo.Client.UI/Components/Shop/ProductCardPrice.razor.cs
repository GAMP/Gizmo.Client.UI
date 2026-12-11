using System.Globalization;

using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Api.Models;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Components
{
    public partial class ProductCardPrice : CustomDOMComponentBase
    {
        [Inject]
        ILocalizationService LocalizationService { get; set; }

        [Parameter]
        public UserProductViewState Product { get; set; }

        [Parameter]
        public decimal? OwnPrice { get; set; }

        protected bool IsFree => Product.UnitPrice == 0 && (Product.UnitPointsPrice ?? 0) == 0;

        protected bool HasOwnPrice => OwnPrice.HasValue;

        protected bool HasPointsPrice => Product.UnitPointsPrice > 0;

        protected string FreeText => LocalizationService.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PRODUCT_PRICE_FREE));

        protected string OwnPriceText => OwnPrice.GetValueOrDefault().ToString("C", CultureInfo.CurrentCulture);

        protected string ListPriceText => Product.UnitPrice.ToString("C", CultureInfo.CurrentCulture);

        protected string PointsText => (Product.UnitPointsPrice ?? 0).ToString("N0", CultureInfo.CurrentCulture);

        protected string ConnectiveText => LocalizationService.GetString(Product.PurchaseOptions.HasFlag(PurchaseOptionType.Or)
            ? nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PRODUCT_PRICE_PURCHASE_OPTION_OR)
            : nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PRODUCT_PRICE_PURCHASE_OPTION_AND));
    }
}
