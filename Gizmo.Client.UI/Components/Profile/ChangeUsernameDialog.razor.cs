using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Forms;
using System.Linq;
using System.Threading.Tasks;

namespace Gizmo.Client.UI.Components
{
    public partial class ChangeUsernameDialog : CustomDOMComponentBase
    {
        [CascadingParameter]
        protected GrafitLocalizationService GrafitLocalization { get; set; }

        [Inject]
        UserChangeUsernameViewService UserChangeUsernameService { get; set; }

        [Inject]
        UserChangeUsernameViewState ViewState { get; set; }

        [Parameter]
        public DialogDisplayOptions DisplayOptions { get; set; }

        [Parameter]
        public EventCallback DismissCallback { get; set; }

        [Parameter]
        public EventCallback<EmptyComponentResult> ResultCallback { get; set; }

        protected string DialogClass => ViewState.IsComplete
            ? "giz-tile-dialog giz-tile-dialog--success"
            : "giz-tile-dialog";

        protected string IconClass => ViewState.IsComplete
            ? "ph-bold ph-check-circle"
            : "ph-bold ph-identification-badge";

        protected string Title => GrafitLocalization.GetString(ViewState.IsComplete
            ? nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_GEN_SUCCESS)
            : nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_CHANGE_USERNAME_TITLE));

        protected string NewUsernameLabel => GrafitLocalization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_CHANGE_USERNAME_NEW_USERNAME));

        protected bool HasError => !string.IsNullOrEmpty(ViewState.ErrorMessage);

        protected string UsernameError => UserChangeUsernameService.EditContext
            .GetValidationMessages(new FieldIdentifier(ViewState, nameof(ViewState.Username)))
            .FirstOrDefault();

        protected bool IsSubmitDisabled => ViewState.IsValid != true || ViewState.IsLoading;

        private async Task CloseDialog()
        {
            await ResultCallback.InvokeAsync();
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
