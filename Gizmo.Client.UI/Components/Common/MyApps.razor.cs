using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;
using Microsoft.Extensions.Logging;

namespace Gizmo.Client.UI.Components
{
    public partial class MyApps : ShellComponentBase
    {
        private const int APPS_CEILING = 8;

        private bool _open;

        [CascadingParameter] protected GrafitLocalizationService GrafitLocalization { get; set; }

        [Inject] FavoritesViewState FavoritesViewState { get; set; }
        [Inject] FavoritesViewService FavoritesViewService { get; set; }
        [Inject] ILogger<MyApps> Logger { get; set; }

        private IReadOnlyList<AppExeViewState> Apps => FavoritesViewState.Executables.Take(APPS_CEILING).ToList();

        private bool HasApps => FavoritesViewState.Executables.Any();

        private string Title => GrafitLocalization.GetString(GrafitResourceKeys.SHELL_MY_APPS);

        private string Note => GrafitLocalization.GetString(GrafitResourceKeys.SHELL_MY_APPS_NOTE);

        private string ExpandedText => _open ? "true" : "false";

        private string ClassName => _open
            ? "giz-header__modules-menu-item giz-my-apps giz-my-apps--open"
            : "giz-header__modules-menu-item giz-my-apps";

        private void Toggle()
        {
            _open = !_open;

            if (_open)
                DispatchWorkflow(RefreshAsync);
        }

        private void Close() => _open = false;

        private async Task RefreshAsync()
        {
            try
            {
                await FavoritesViewService.RefilterAsync(CancellationToken.None);
            }
            catch (Exception exception)
            {
                Logger.LogError(exception, "Could not load the customer's most launched apps.");
            }
        }

        protected override void OnInitialized()
        {
            this.SubscribeChange(FavoritesViewState);

            DispatchWorkflow(RefreshAsync);

            base.OnInitialized();
        }

        public override void Dispose()
        {
            this.UnsubscribeChange(FavoritesViewState);

            base.Dispose();
        }
    }
}
