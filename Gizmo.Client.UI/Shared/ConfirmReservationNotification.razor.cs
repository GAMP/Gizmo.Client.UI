using System.Threading.Tasks;
using Gizmo.Client.UI.Components;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI
{
    public partial class ConfirmReservationNotification : CustomDOMComponentBase
    {
        [CascadingParameter] protected GrafitLocalizationService GrafitLocalization { get; set; }

        [Inject]
        ILocalizationService LocalizationService { get; set; }

        [Inject]
        ConfirmReservationNotificationViewService ConfirmReservationNotificationViewService { get; set; }

        [Inject]
        HostReservationViewState HostReservationViewState { get; set; }

        [CascadingParameter]
        protected NotificationsHost Parent { get; set; }

        [Parameter]
        public int Identifier { get; set; }

        [Parameter]
        public EventCallback DismissCallback { get; set; }

        [Parameter]
        public EventCallback<EmptyComponentResult> ResultCallback { get; set; }

        [Parameter]
        public EventCallback<int> OnClose { get; set; }

        private bool IsPaymentStep => ConfirmReservationNotificationViewService.ViewState.Step == 1;

        private string MessageText
        {
            get
            {
                var kept = ClientFeatures.SessionsKept(HostReservationViewState);

                if (IsPaymentStep)
                    return GrafitLocalization.GetString(kept ? GrafitResourceKeys.SHELL_RESV_NOTIF_MSG_PAY_KEPT : GrafitResourceKeys.SHELL_RESV_NOTIF_MSG_PAY);

                return GrafitLocalization.GetString(kept ? GrafitResourceKeys.SHELL_RESV_NOTIF_MSG_CODE_KEPT : GrafitResourceKeys.SHELL_RESV_NOTIF_MSG_CODE);
            }
        }

        private Task OpenPaymentDialogAsync()
        {
            return ConfirmReservationNotificationViewService.OpenPaymentDialogAsync();
        }

        private void Ignore()
        {
            ConfirmReservationNotificationViewService.Ignore();
        }

        private async Task CloseNotification()
        {
            ConfirmReservationNotificationViewService.Dismiss();
        }

        protected override void OnInitialized()
        {
            this.SubscribeChange(ConfirmReservationNotificationViewService.ViewState);

            base.OnInitialized();
        }

        public override void Dispose()
        {
            this.UnsubscribeChange(ConfirmReservationNotificationViewService.ViewState);

            base.Dispose();
        }
    }
}
