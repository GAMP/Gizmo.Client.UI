using System;
using System.Threading.Tasks;
using Gizmo;
using Gizmo.Client.UI;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.UI.Services;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Pages
{
    [Route(ClientRoutes.PasswordRecoveryConfirmationRoute)]
    public partial class PasswordRecoveryConfirmation : CustomDOMComponentBase
    {
        [CascadingParameter] protected GrafitLocalizationService GrafitLocalization { get; set; }

        [Inject]
        ILocalizationService LocalizationService { get; set; }

        [Inject]
        PasswordRecoveryConfirmationViewService PasswordRecoveryConfirmationViewService { get; set; }

        [Inject]
        NavigationService NavigationService { get; set; }

        [Inject]
        UserRegistrationConfigurationViewState UserRegisterConfigurationViewState { get; set; }

        private void OpenRegistration() => NavigationService.NavigateTo(ClientRoutes.RegistrationIndexRoute);

        [Inject]
        PasswordRecoveryConfirmationViewState ViewState { get; set; }

        [Inject]
        IPasswordRecoverySessionService PasswordRecoverySession { get; set; }

        protected string CodeSubtitle
        {
            get
            {
                var destination = PasswordRecoverySession.Destination;
                if (!string.IsNullOrWhiteSpace(destination))
                    return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_CODE_SENT_TO, destination.Trim());

                var provider = PasswordRecoverySession.ActiveProvider?.Name;
                if (!string.IsNullOrWhiteSpace(provider))
                    return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_CODE_SENT_VIA, provider.Trim());

                return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_CODE_SENT);
            }
        }

        protected string TimerText => $"{ViewState.SecondsLeft / 60}:{ViewState.SecondsLeft % 60:D2}";

        protected bool IsConfirmDisabled =>
            ViewState.IsLoading || ViewState.IsValid == false || string.IsNullOrEmpty(ViewState.ConfirmationCode);

        protected bool IsResendDisabled => !ViewState.TimerExpired || ViewState.IsLoading;

        private void OnCodeChanged(string value) => PasswordRecoveryConfirmationViewService.SetConfirmationCode(value);

        private Task ConfirmAsync() => PasswordRecoveryConfirmationViewService.Confirm();

        private void Back() => NavigationService.NavigateTo(ClientRoutes.PasswordRecoveryRoute);

        private async Task ResendCode()
        {
            await PasswordRecoveryConfirmationViewService.RestartTimerAsync();
        }

        public void OnCloseButtonClickHandler()
        {
            PasswordRecoveryConfirmationViewService.Reset();
        }

        protected bool IsRedirect => ViewState.Action == PasswordRecoveryAction.Redirect && ViewState.RedirectUrl is not null;

        protected bool IsCall => ViewState.Action == PasswordRecoveryAction.Call;

        protected bool IsPush => ViewState.Action == PasswordRecoveryAction.Push;

        protected string BranchTitle => IsCall
            ? GrafitLocalization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PASSWORD_RECOVERY_CALL_TITLE))
            : IsPush
                ? GrafitLocalization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PASSWORD_RECOVERY_PUSH_TITLE))
                : GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_QR_TITLE);

        protected string BranchLead => IsCall
            ? GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_CALL_LEAD)
            : IsPush
                ? GrafitLocalization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_PASSWORD_RECOVERY_PUSH_SUBTITLE))
                : GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_QR_LEAD);

        protected string WaitGlyph => IsCall ? "ph-fill ph-phone-call" : "ph-fill ph-bell-ringing";

        protected string WaitNumber => IsCall ? ViewState.CallPhoneNumber : PasswordRecoverySession.Destination;

        protected string WaitClass => ViewState.IsExpired ? "giz-signin__wait giz-signin__wait--expired" : "giz-signin__wait";

        private void SelectOtherMethod() => PasswordRecoveryConfirmationViewService.SelectOtherMethod();

        protected string QrCardClass => ViewState.IsQrExpired
            ? "giz-signin__qr-card giz-signin__qr-card--expired"
            : "giz-signin__qr-card";

        protected string QrTitle => ViewState.IsQrExpired
            ? GrafitLocalization.GetString(nameof(Gizmo.Client.UI.Resources.Properties.Resources.GIZ_REGISTRATION_REDIRECT_QR_EXPIRED))
            : GrafitLocalization.GetString(GrafitResourceKeys.SHELL_RECOVERY_WAITING);

        private string GetProviderDisplayName()
        {
            return PasswordRecoverySession.ActiveProvider?.Name ?? string.Empty;
        }

        private Icons GetProviderIcon()
        {
            var channelGuid = PasswordRecoverySession.ActiveProvider?.ChannelGuid ?? Guid.Empty;
            return ChannelIcons.ResolveChannelIcon(channelGuid);
        }

        private string GetProviderIconCssClass()
        {
            var channelGuid = PasswordRecoverySession.ActiveProvider?.ChannelGuid.ToString("D") ?? string.Empty;
            if (channelGuid.Equals(CommunicationChannels.Telegram, StringComparison.OrdinalIgnoreCase))
                return "giz-registration-redirect__provider-icon--telegram";
            if (channelGuid.Equals(CommunicationChannels.FacebookMessenger, StringComparison.OrdinalIgnoreCase))
                return "giz-registration-redirect__provider-icon--facebook";
            return string.Empty;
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
