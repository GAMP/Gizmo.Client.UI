#nullable enable

using System;
using System.Net;
using System.Text.RegularExpressions;

using Gizmo.Client.UI.View.States;

namespace Gizmo.Client.UI
{
    public sealed record NewsPicture(string? Url, string? Link, string Text)
    {
        private static readonly Regex _image = new(@"<img\b[^>]*?\bsrc\s*=\s*(?:""(?<src>[^""]*)""|'(?<src>[^']*)'|(?<src>[^\s>]+))[^>]*>", RegexOptions.IgnoreCase);
        private static readonly Regex _link = new(@"<a\b[^>]*?\bhref\s*=\s*(?:""(?<href>[^""]*)""|'(?<href>[^']*)'|(?<href>[^\s>]+))", RegexOptions.IgnoreCase);
        private static readonly Regex _media = new(@"<(video|iframe|object|embed|svg|canvas|audio|table|style|script)\b", RegexOptions.IgnoreCase);
        private static readonly Regex _code = new(@"<(style|script)\b.*?</\1\s*>|<!--.*?-->", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        private static readonly Regex _tags = new("<[^>]*>");
        private static readonly Regex _invisible = new("[\u200B-\u200D\uFEFF]");

        public bool HasText => HasWords(Text);

        public static NewsPicture Of(AdvertisementViewState news)
        {
            var body = news.Body ?? string.Empty;
            var image = FirstImage(body);

            if (news.IsCustomTemplate)
            {
                return image is not null && IsPictureOnly(body)
                    ? new(Source(image), FirstLink(body), string.Empty)
                    : new(null, null, body);
            }

            if (!string.IsNullOrWhiteSpace(news.ThumbnailUrl))
                return new(news.ThumbnailUrl, null, body);

            if (image is not null)
                return new(Source(image), null, body.Remove(image.Index, image.Length));

            return HasWords(body) || string.IsNullOrWhiteSpace(news.Title)
                ? new(null, null, body)
                : new(null, null, $"<h2>{WebUtility.HtmlEncode(news.Title)}</h2>");
        }

        public static bool HasWords(string? html) =>
            !string.IsNullOrWhiteSpace(_invisible.Replace(WebUtility.HtmlDecode(_tags.Replace(_code.Replace(html ?? string.Empty, string.Empty), string.Empty)), string.Empty));

        private static Match? FirstImage(string html)
        {
            for (var match = _image.Match(html); match.Success; match = match.NextMatch())
            {
                if (!string.IsNullOrWhiteSpace(match.Groups["src"].Value))
                    return match;
            }

            return null;
        }

        private static string Source(Match image) => WebUtility.HtmlDecode(image.Groups["src"].Value).Trim();

        private static bool IsPictureOnly(string html) =>
            _image.Matches(html).Count == 1 && !_media.IsMatch(html) && !HasWords(html);

        private static string? FirstLink(string html)
        {
            var match = _link.Match(html);

            if (!match.Success)
                return null;

            var href = WebUtility.HtmlDecode(match.Groups["href"].Value).Trim();

            return Uri.TryCreate(href, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
                ? href
                : null;
        }
    }
}
