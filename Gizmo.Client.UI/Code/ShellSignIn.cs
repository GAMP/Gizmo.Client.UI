namespace Gizmo.Client.UI
{
    public sealed class ShellSignIn
    {
        public bool IntroPlayed { get; private set; }

        public bool MyAppsLoaded { get; private set; }

        public void MarkIntroPlayed() => IntroPlayed = true;

        public void MarkMyAppsLoaded() => MyAppsLoaded = true;

        public void Reset()
        {
            IntroPlayed = false;
            MyAppsLoaded = false;
        }
    }
}
