using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;

using Gizmo.Client.UI.Localization.Resources;
using Gizmo.Client.UI.Localization.Services;
using Gizmo.Client.UI.Services;
using Gizmo.Client.UI.View.Services;
using Gizmo.Client.UI.View.States;
using Gizmo.Web.Api.Models;
using Gizmo.Web.Components;
using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Shared
{
    public partial class MenuActiveApplicationCard : CustomDOMComponentBase
    {
        private AppExeViewState _bound;
        private AppExeExecutionViewState _execution;
        private IReadOnlyList<PersonalFileViewState> _files = new List<PersonalFileViewState>();
        private bool _filesOpen;

        [Inject]
        AppExecutionService AppExecutionService { get; set; }

        [Inject]
        AppExeExecutionViewStateLookupService AppExeExecutionViewStateLookupService { get; set; }

        [Inject]
        PersonalFileViewStateLookupService PersonalFileViewStateLookupService { get; set; }

        [CascadingParameter]
        GrafitLocalizationService GrafitLocalization { get; set; }

        [Parameter]
        public AppExeViewState Executable { get; set; }

        protected bool IsBusy => _execution?.IsActive == true;

        protected bool IsRunning => !IsBusy && _execution?.IsRunning == true;

        protected bool HasFailed => !IsBusy && !IsRunning && _execution?.IsFailed == true;

        protected bool CanLaunch => !IsBusy && (!IsRunning || Executable.Options.HasFlag(ExecutableOptionType.MultiRun));

        protected string CardClass => IsBusy || IsRunning
            ? "giz-active-app-card"
            : HasFailed ? "giz-active-app-card giz-active-app-card--closed giz-active-app-card--failed" : "giz-active-app-card giz-active-app-card--closed";

        protected string LaunchClass => IsRunning
            ? "giz-active-app-card__act"
            : "giz-active-app-card__act giz-active-app-card__act--go giz-active-app-card__act--open";

        protected bool HasFiles => _files.Count > 0;

        protected IReadOnlyList<PersonalFileViewState> Files => _files;

        protected bool ShowFiles => _filesOpen && _files.Count > 1;

        protected string FilesClass => ShowFiles
            ? "giz-active-app-card__act giz-active-app-card__act--open"
            : "giz-active-app-card__act";

        protected string FilesExpanded => ShowFiles ? "true" : "false";

        protected string StatusText
        {
            get
            {
                if (IsRunning)
                    return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_APPS_RUNNING);

                if (HasFailed)
                    return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_APPS_FAILED);

                if (!IsBusy)
                    return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_APPS_CLOSED);

                if (_execution.IsIndeterminate)
                    return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_APPS_STARTING);

                return GrafitLocalization.GetString(GrafitResourceKeys.SHELL_APPS_LOADING,
                    decimal.Round(_execution.Progress).ToString("0", CultureInfo.CurrentCulture));
            }
        }

        protected string AutoLaunchClass => Executable.AutoLaunch
            ? "giz-active-app-card__act giz-active-app-card__act--on"
            : "giz-active-app-card__act";

        protected Task ToggleAutoLaunch() =>
            AppExecutionService.SetAutoLaunchAsync(Executable.ExecutableId, !Executable.AutoLaunch);

        protected Task Repair() =>
            AppExecutionService.AppExeExecuteAsync(Executable.ExecutableId, true, default);

        protected Task Launch() =>
            AppExecutionService.AppExeExecuteAsync(Executable.ExecutableId, false, default);

        protected Task Terminate() =>
            AppExecutionService.AppExeTerminateAsync(Executable.ExecutableId);

        protected Task Abort() =>
            AppExecutionService.AppExeAbortAsync(Executable.ExecutableId);

        protected Task OpenFiles()
        {
            if (_files.Count == 1)
                return OpenFile(_files[0]);

            _filesOpen = !_filesOpen;
            return Task.CompletedTask;
        }

        protected Task OpenFile(PersonalFileViewState file) =>
            AppExecutionService.PersonalFileExploreAsync(Executable.ExecutableId, file.PersonalFileId);

        #region OVERRIDES

        protected override async Task OnParametersSetAsync()
        {
            if (!ReferenceEquals(Executable, _bound))
                await BindAsync(Executable);

            await base.OnParametersSetAsync();
        }

        private async Task BindAsync(AppExeViewState executable)
        {
            Unbind();

            _bound = executable;
            _filesOpen = false;
            _files = new List<PersonalFileViewState>();

            if (executable == null)
                return;

            this.SubscribeChange(executable);

            _execution = await AppExeExecutionViewStateLookupService.GetStateAsync(executable.ExecutableId);

            if (_execution != null)
                this.SubscribeChange(_execution);

            var files = new List<PersonalFileViewState>();

            foreach (var file in executable.PersonalFiles)
                files.Add(await PersonalFileViewStateLookupService.GetStateAsync(file.PersonalFileId));

            _files = files.Where(a => a != null).ToList();
        }

        private void Unbind()
        {
            if (_execution != null)
                this.UnsubscribeChange(_execution);

            if (_bound != null)
                this.UnsubscribeChange(_bound);

            _execution = null;
            _bound = null;
        }

        public override void Dispose()
        {
            Unbind();

            base.Dispose();
        }

        #endregion
    }
}
