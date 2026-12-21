using System.Collections.Generic;
using System.Linq;

using Gizmo.Web.Components;

using Microsoft.AspNetCore.Components;

namespace Gizmo.Client.UI.Components
{
    public partial class PayWayChooser : ComponentBase
    {
        protected static string SegmentClass(PaySegment segment)
        {
            var classes = "giz-buy__seg-item";

            if (segment.IsOn)
                classes += " giz-buy__seg-item--on";

            if (segment.IsShort)
                classes += " giz-buy__seg-item--short";

            if (segment.Kind == PayWayKind.Points)
                classes += " giz-buy__seg-item--points";

            return classes;
        }

        [Parameter]
        public string Caption { get; set; }

        [Parameter]
        public IReadOnlyList<PaySegment> Segments { get; set; }

        [Parameter]
        public IEnumerable<PayWay> Chips { get; set; } = System.Array.Empty<PayWay>();

        [Parameter]
        public bool ShowChips { get; set; }

        [Parameter]
        public PayWay Selected { get; set; }

        [Parameter]
        public PayWay Single { get; set; }

        [Parameter]
        public string SingleNote { get; set; }

        [Parameter]
        public bool Disabled { get; set; }

        [Parameter]
        public EventCallback<PaySegment> OnSegment { get; set; }

        [Parameter]
        public EventCallback<PayWay> OnWay { get; set; }

        [Parameter]
        public IEnumerable<PayWay> Rest { get; set; }

        [Parameter]
        public string RestCaption { get; set; }

        [Parameter]
        public PayWay RestSelected { get; set; }

        [Parameter]
        public EventCallback<PayWay> OnRest { get; set; }

        protected bool ShowRest => Rest is not null && Rest.Any();
    }
}
