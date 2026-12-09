using System.Threading.Tasks;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Shared
{
    public partial class SnowGlobeButton : CustomDOMComponentBase
    {
        [CascadingParameter]
        protected GrafitLocalizationService GrafitLocalization { get; set; }

        protected string Label => GrafitLocalization.GetString(GrafitResourceKeys.SHELL_SNOW_GLOBE);

        protected async Task Shake() => await InvokeVoidAsync("grafitSnowShake");
    }
}
