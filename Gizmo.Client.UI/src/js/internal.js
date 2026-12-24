//plain object namespace on purpose: the .NET 10 js interop resolver (findObjectMember in blazor.webview.js)
//only traverses intermediate path segments whose typeof is "object", so a class (typeof "function") used as
//a namespace breaks dotted invocations like "InternalFunctions.FullScreen.SubscribeOnFullScreenChange"
//with "('FullScreen' was undefined)".
window.InternalFunctions = {
  dotnetObjectReference: null,

  SetDotnetObjectReference(value) {
    InternalFunctions.dotnetObjectReference = value;
  },

  FullScreen: {
    //registered listeners kept per callback name so unsubscribe removes the exact handler instances
    listeners: {},

    /**
     * Subscribes to browser full screen change event.
     * @param {string} callbackName callBack function name.
     */
    async SubscribeOnFullScreenChange(callbackName) {
      try {
        InternalFunctions.FullScreen.subscribe(callbackName);
      } catch (error) {
        await InternalFunctions.dotnetObjectReference.invokeMethodAsync(
          callbackName,
          false,
          error.message
        );
      }
    },

    /**
     * Unsubscribes from browser full screen change event.
     * @param {string} callbackName callBack function name.
     */
    async UnsubscribeOnFullScreenChange(callbackName) {
      try {
        InternalFunctions.FullScreen.unsubscribe(callbackName);
      } catch (error) {
        await InternalFunctions.dotnetObjectReference.invokeMethodAsync(
          callbackName,
          false,
          error.message
        );
      }
    },

    subscribe(callbackName) {
      const fullScreen = InternalFunctions.FullScreen;

      if (fullScreen.listeners[callbackName]) return;

      const listener = (_) => fullScreen.fullScreenChangeHandler(callbackName);
      fullScreen.listeners[callbackName] = listener;

      window.addEventListener("fullscreenchange", listener);
      window.addEventListener("mozfullscreenchange", listener);
      window.addEventListener("webkitfullscreenchange", listener);
      window.addEventListener("msfullscreenchange", listener);
    },

    unsubscribe(callbackName) {
      const fullScreen = InternalFunctions.FullScreen;

      const listener = fullScreen.listeners[callbackName];
      if (!listener) return;

      delete fullScreen.listeners[callbackName];

      window.removeEventListener("fullscreenchange", listener);
      window.removeEventListener("mozfullscreenchange", listener);
      window.removeEventListener("webkitfullscreenchange", listener);
      window.removeEventListener("msfullscreenchange", listener);
    },

    /**
     * Handles full screen mode change events.
     * @param {string} callbackName - The name of the method to be called when the full screen mode is changed.
     */
    async fullScreenChangeHandler(callbackName) {
      try {
        let isFullScreen =
          document.fullscreenElement ||
          document.mozFullScreenElement ||
          document.webkitFullscreenElement ||
          document.msFullscreenElement;

        isFullScreen = !!isFullScreen;

        await InternalFunctions.dotnetObjectReference.invokeMethodAsync(
          callbackName,
          isFullScreen,
          null
        );
      } catch (error) {
        await InternalFunctions.dotnetObjectReference.invokeMethodAsync(
          callbackName,
          false,
          error.message
        );
      }
    },
  },
};

// Replays the page entrance (.giz-app__body > *) after a navigation.
window.restartPageTransition = function restartPageTransition() {
    const page = document.querySelector(".giz-app__body > *");

    if (!page) {
        return;
    }

    page.style.animation = "none";
    void page.offsetWidth;
    page.style.animation = "";
};

window.ClientFullScreen = window.appsSticky = function appsSticky() {
  var container = document.querySelector(".giz-apps__body__content");
  if (!container) return;

  var sectionHeader = container.querySelector(".giz-section__header");
  if (!sectionHeader) return;

  if (
    sectionHeader.getBoundingClientRect().top -
      container.getBoundingClientRect().top ==
    0
  ) {
    sectionHeader.style.visibility = "hidden";
    container.classList.add("giz-apps__body__content--stuck");

    var parent = container.closest(".giz-apps__body");
    if (!parent) return;

    var stuck = parent.querySelector(".giz-section--stuck");
    if (!stuck) return;

    stuck.classList.add("visible");
  } else {
    sectionHeader.style.visibility = "visible";
    container.classList.remove("giz-apps__body__content--stuck");

    var parent = container.closest(".giz-apps__body");
    if (!parent) return;

    var stuck = parent.querySelector(".giz-section--stuck");
    if (!stuck) return;

    stuck.classList.remove("visible");
  }
};

// Measures two rects and writes classes: coalesced onto one animation frame and
// registered passive, so a long list scrolls without a forced layout per event.
var appsStickyFrame = null;

function appsStickyScroll() {
  if (appsStickyFrame !== null) return;

  appsStickyFrame = requestAnimationFrame(function () {
    appsStickyFrame = null;
    appsSticky();
  });
}

window.registerAppsSticky = function registerAppsSticky() {
  var container = document.querySelector(".giz-apps__body__content");
  if (!container) return;

  container.addEventListener("scroll", appsStickyScroll, { passive: true });
};

window.unregisterAppsSticky = function unregisterAppsSticky() {
  if (appsStickyFrame !== null) {
    cancelAnimationFrame(appsStickyFrame);
    appsStickyFrame = null;
  }

  var container = document.querySelector(".giz-apps__body__content");
  if (!container) return;

  container.removeEventListener("scroll", appsStickyScroll);
};

var adsCollapsed = false;

window.resetAutoHideAds = function resetAutoHideAds() {
  adsCollapsed = false;
};

window.autoHideAds = function autoHideAds() {
  if (!adsCollapsed) {
    var container = document.querySelector(".giz-ads-container");
    var expander = container.querySelector(".giz-expansion-panel");

    if (expander.classList.contains("expanded")) {
      expansionPanelToggle(expander);
    }
    adsCollapsed = true;
  }
};

window.registerAdsAutoCollapse = function registerAdsAutoCollapse() {
  var container = document.querySelector(".giz-ads-container");
  if (!container) return;

  var expander = container.querySelector(".giz-expansion-panel");
  if (!expander) return;

  if (expander.classList.contains("expanded")) adsCollapsed = false;
  else adsCollapsed = true;

  var header = expander.querySelector(".giz-expansion-panel__header");
  if (!header) return;

  header.addEventListener("click", resetAutoHideAds);
  container.addEventListener("scroll", autoHideAds, { passive: true });
};

window.unregisterAdsAutoCollapse = function unregisterAdsAutoCollapse() {
  var container = document.querySelector(".giz-home__body");
  if (!container) return;

  var expander = container.querySelector(".giz-expansion-panel");
  if (!expander) return;

  var header = expander.querySelector(".giz-expansion-panel__header");
  if (!header) return;

  header.removeEventListener("click", resetAutoHideAds);
  container.removeEventListener("scroll", autoHideAds);

  resetAutoHideAds();
};

//Popups

var registeredPopups = [];

window.registerPopup = function registerPopup(element) {
  registeredPopups.push({
    element: element,
    open: false,
  });
  //console.log('registerPopup');
  //console.log(element);
};

window.unregisterPopup = function unregisterPopup(element) {
    var objRefIndex = -1;

    registeredPopups.forEach((item, index) => {
        if (item.element.id == element.id)
            objRefIndex = index;
    });

    if (objRefIndex > -1) {
        registeredPopups.splice(objRefIndex, 1);

        //console.log('unregisterPopup');
        //console.log(element);
    }
};

window.isPointWithinRect = function isPointWithinRect(
  x,
  y,
  left,
  top,
  right,
  bottom
) {
  if (x < left || x > right) return false;

  if (y < top || y > bottom) return false;

  return true;
};

window.closeOpenPopups = function closeOpenPopups(event, exceptSelector) {
    registeredPopups.forEach(function (value, index, array) {
        const popup = value.element;
        if (exceptSelector && popup.matches(exceptSelector)) {
            return;
        }
        if (popup.classList.contains("open")) {
            var popupContent;
            if (popup.classList.contains("giz-client-popup")) {
                popupContent = popup;
            } else {
                popupContent = popup.querySelector(".giz-dropdown-menu__content");
            }
            if (popupContent) {
                var bbox = popupContent.getBoundingClientRect();
                if (
                    !isPointWithinRect(
                        event.clientX,
                        event.clientY,
                        bbox.left,
                        bbox.top,
                        bbox.right,
                        bbox.bottom
                    )
                ) {
                    //popup.classList.remove('open');

                    closePopupEventListenerReferences.forEach((item) => {
                        item.invokeMethodAsync("OnClosePopupEvent", popup.id);
                    });
                }
            }
        }
    });
};
/*window.onclick = function (event) {
    closeOpenPopups from here does not work
}*/
var closePopupEventListenerReferences = [];
window.addClosePopupEventListener = function addClosePopupEventListener(
  objRef
) {
  closePopupEventListenerReferences.push(objRef);
};

window.removeClosePopupEventListener =
  function removeClosePopupEventListener(objRef) {
    var index = findElementIndexById(closePopupEventListenerReferences, objRef);
    if (index > -1) {
      closePopupEventListenerReferences.splice(index, 1);
    }
  };

//End Popups

var registeredTabs = [];

window.getRegisteredTab = function getRegisteredTab(element) {
  for (var i = 0; i < registeredTabs.length; i++) {
    if (registeredTabs[i].element == element) return registeredTabs[i];
  }
};

window.registerTab = function registerTab(element) {
  var registeredTab = getRegisteredTab(element);

  if (!registeredTab) {
    registeredTab = {
      element: element,
      scroll: 0,
    };
    registeredTabs.push(registeredTab);
  }

  var wrapper = element.querySelector(".giz-client-tab__wrapper");
  var content = wrapper.querySelector(".giz-client-tab__content");

  var wrapperBox = wrapper.getBoundingClientRect();
  var contentBox = content.getBoundingClientRect();

  var previous = element.querySelector(".giz-client-tab__previous");
  var next = element.querySelector(".giz-client-tab__next");

  if (content.scrollWidth <= wrapperBox.width) {
    previous.style.display = "none";
    next.style.display = "none";
  } else {
    previous.disabled = true;
    next.disabled = false;
  }

  return registeredTab;
};

window.unregisterTab = function unregisterTab(element) {};

window.tabScrollPrevious = function tabScrollPrevious(element) {
  var registeredTab = getRegisteredTab(element);
  if (!registeredTab) {
    registeredTab = registerTab(element);
  }

  var wrapper = element.querySelector(".giz-client-tab__wrapper");
  var content = wrapper.querySelector(".giz-client-tab__content");

  var wrapperBox = wrapper.getBoundingClientRect();
  var contentBox = content.getBoundingClientRect();

  var previousScroll = registeredTab.scroll;

  var previous = element.querySelector(".giz-client-tab__previous");
  var next = element.querySelector(".giz-client-tab__next");

  next.disabled = false;
  var nextScroll = previousScroll - wrapperBox.width;
  if (nextScroll < 0) {
    nextScroll = 0;

    previous.disabled = true;
  } else {
    previous.disabled = false;
  }

  registeredTab.scroll = nextScroll;
  content.style.marginLeft = "-" + nextScroll + "px";
};

window.tabScrollNext = function tabScrollNext(element) {
  var registeredTab = getRegisteredTab(element);
  if (!registeredTab) {
    registeredTab = registerTab(element);
  }

  var wrapper = element.querySelector(".giz-client-tab__wrapper");
  var content = wrapper.querySelector(".giz-client-tab__content");

  var wrapperBox = wrapper.getBoundingClientRect();
  var contentBox = content.getBoundingClientRect();

  var previousScroll = registeredTab.scroll;

  var previous = element.querySelector(".giz-client-tab__previous");
  var next = element.querySelector(".giz-client-tab__next");

  previous.disabled = false;
  var nextScroll = previousScroll + wrapperBox.width;
  if (nextScroll >= content.scrollWidth - wrapperBox.width) {
    nextScroll = content.scrollWidth - wrapperBox.width;

    next.disabled = true;
  } else {
    next.disabled = false;
  }

  registeredTab.scroll = nextScroll;
  content.style.marginLeft = "-" + nextScroll + "px";
};

window.tabItemBringIntoView = function tabItemBringIntoView(element) {
  var tab = element.parentElement.parentElement.parentElement;
  var registeredTab = getRegisteredTab(tab);
  if (!registeredTab) {
    registeredTab = registerTab(tab);
  }

  var elementBox = element.getBoundingClientRect();
  var content = element.parentElement;
  var contentBox = content.getBoundingClientRect();
  var wrapper = content.parentElement;
  var wrapperBox = wrapper.getBoundingClientRect();

  var previous = tab.querySelector(".giz-client-tab__previous");
  var next = tab.querySelector(".giz-client-tab__next");

  if (elementBox.left < wrapperBox.left) {
    var previousScroll = registeredTab.scroll;

    next.disabled = false;
    var nextScroll = previousScroll - (wrapperBox.left - elementBox.left);
    if (nextScroll <= 0) {
      nextScroll = 0;

      previous.disabled = true;
    } else {
      previous.disabled = false;
    }

    registeredTab.scroll = nextScroll;
    content.style.marginLeft = "-" + nextScroll + "px";
  }

  if (elementBox.right > contentBox.right) {
    var previousScroll = registeredTab.scroll;

    previous.disabled = false;
    var nextScroll = previousScroll + (elementBox.right - contentBox.right);
    if (nextScroll > content.scrollWidth - wrapperBox.width) {
      nextScroll = content.scrollWidth - wrapperBox.width;

      next.disabled = true;
    } else {
      next.disabled = false;
    }

    registeredTab.scroll = nextScroll;
    content.style.marginLeft = "-" + nextScroll + "px";
  }
};

var expandingOperations = [];

window.expandElement = function expandElement(element) {
  if (element) {
    if (expandingOperations[element]) {
      clearTimeout(expandingOperations[element]);
      expandingOperations[element] = null;
    }

    if (element.classList.contains("collapsing")) {
      element.classList.remove("collapsing");
    }

    element.classList.add("open");

    var height = element.getBoundingClientRect().height;

    element.style.setProperty("--abh", height + "px");
    element.classList.add("expanding");

    var expandingTimeout = setTimeout(
      function () {
        element.classList.remove("expanding");
        expandingOperations[element] = null;
      },
      500,
      element
    );

    expandingOperations[element] = expandingTimeout;
  }
};

window.collapseElement = function collapseElement(element) {
  if (element) {
    if (expandingOperations[element]) {
      clearTimeout(expandingOperations[element]);
      expandingOperations[element] = null;
    }

    if (element.classList.contains("open")) {
      if (element.classList.contains("expanding")) {
        element.classList.remove("expanding");
      }
      var height = element.getBoundingClientRect().height;

      element.style.setProperty("--abh", height + "px");
      element.classList.add("collapsing");

      var expandingTimeout = setTimeout(
        function () {
          element.classList.remove("open");
          element.classList.remove("collapsing");
          expandingOperations[element] = null;
        },
        500,
        element
      );

      expandingOperations[element] = expandingTimeout;
    }
  }
};

/*window.addEventListener("load", (event) => {
    console.log("page is fully loaded");
});

window.addEventListener("mousedown", (event) => {
    console.log(event.button);

    if (event.button == 3 || event.button == 4) {
        event.preventDefault();
        event.stopImmediatePropagation();
        event.stopPropagation();
        console.log("try");
    }
});*/

window.navigationGoBack = function navigationGoBack() {
  window.history.back();
};

window.navigationBlock = function navigationBlock() {
  window.addEventListener("unload", function () {
    console.log("unload");
    console.log(document.URL);
  });

  window.addEventListener("beforeunload", function () {
    console.log("beforeunload");
    console.log(document.URL);
  });

  window.addEventListener("pagehide", function () {
    console.log("pagehide");
    console.log(document.URL);
  });

  window.addEventListener("load", function () {
    console.log("load");
    console.log(document.URL);
  });

  window.addEventListener("pushState", function () {
    console.log("pushState");
    console.log(document.URL);
  });

  window.addEventListener("replaceState", function () {
    console.log("replaceState");
    console.log(document.URL);
  });

  window.addEventListener("popstate", function () {
    console.log("popstate");
    console.log(document.URL);

    if (document.URL.endsWith("/")) window.history.go(1);

    if (document.URL.endsWith("/registrationindex")) window.history.go(-1);
  });
};

/*function test() {
    window.location.replace("https://localhost:5001/home");
}*/

window.productDetailsFitHostGroups = function productDetailsFitHostGroups(
  element
) {
  try {
    if (element) {
      var additional = element.querySelector(
        ".giz-time-product-host-group--additional"
      );
      if (additional) {
        var items = element.querySelectorAll(
          ".giz-time-product-host-group.dynamic"
        );

        for (var i = 0; i < items.length; i++) {
          items[i].style = "display: block";
        }

        additional.style = "display: block";
        additional.innerHTML = "+99";

        var elementr = element.getBoundingClientRect();
        if (element.scrollWidth > elementr.width) {
          var additionalr = additional.getBoundingClientRect();

          var gap = 8;

          if (items.length > 0) {
            if (items.length > 1) {
              gap =
                items[1].getBoundingClientRect().left -
                items[0].getBoundingClientRect().right;
            } else {
              gap = additionalr.left - items[0].getBoundingClientRect().right;
            }
          }

          var total = additionalr.width;
          var hidden = 0;

          for (var i = 0; i < items.length; i++) {
            if (total > elementr.width) {
              items[i].style = "display: none";
              hidden += 1;
            } else {
              items[i].style = "display: block";
              var hideAdditional = false;

              if (hidden == 0 && i == items.length - 1) {
                //If this is the last item check if we can fit it in.
                if (
                  elementr.width >
                  total -
                    additionalr.width +
                    items[i].getBoundingClientRect().width
                ) {
                  hideAdditional = true;
                }
              }

              if (hideAdditional) {
                additional.style = "display: none";
              } else {
                total += items[i].getBoundingClientRect().width + gap;
                if (total > elementr.width) {
                  items[i].style = "display: none";
                  hidden += 1;
                }
              }
            }
          }

          if (hidden > 0) {
            additional.style = "display: block";
            additional.innerHTML = "+" + hidden.toString();
          } else {
            additional.style = "display: none";
          }
        } else {
          additional.style = "display: none";
        }
      }
    }
  } catch (error) {
    console.error(error);
  }
};

window.userTimeProductsFitHostGroups = function userTimeProductsFitHostGroups(
    element
) {
    try {
        if (element) {
            var additional = element.querySelector(
                ".giz-user-time-products-host-group--additional"
            );
            if (additional) {
                var items = element.querySelectorAll(
                    ".giz-user-time-products-host-group.dynamic"
                );

                for (var i = 0; i < items.length; i++) {
                    items[i].style = "display: block";
                }

                additional.style = "display: block";
                additional.innerHTML = "+99";

                var elementr = element.getBoundingClientRect();
                if (element.scrollWidth > elementr.width) {
                    var additionalr = additional.getBoundingClientRect();

                    var gap = 8;

                    if (items.length > 0) {
                        if (items.length > 1) {
                            gap =
                                items[1].getBoundingClientRect().left -
                                items[0].getBoundingClientRect().right;
                        } else {
                            gap = additionalr.left - items[0].getBoundingClientRect().right;
                        }
                    }

                    var total = additionalr.width;
                    var hidden = 0;

                    for (var i = 0; i < items.length; i++) {
                        if (total > elementr.width) {
                            items[i].style = "display: none";
                            hidden += 1;
                        } else {
                            items[i].style = "display: block";
                            var hideAdditional = false;

                            if (hidden == 0 && i == items.length - 1) {
                                //If this is the last item check if we can fit it in.
                                if (
                                    elementr.width >
                                    total -
                                    additionalr.width +
                                    items[i].getBoundingClientRect().width
                                ) {
                                    hideAdditional = true;
                                }
                            }

                            if (hideAdditional) {
                                additional.style = "display: none";
                            } else {
                                total += items[i].getBoundingClientRect().width + gap;
                                if (total > elementr.width) {
                                    items[i].style = "display: none";
                                    hidden += 1;
                                }
                            }
                        }
                    }

                    if (hidden > 0) {
                        additional.style = "display: block";
                        additional.innerHTML = "+" + hidden.toString();
                    } else {
                        additional.style = "display: none";
                    }
                } else {
                    additional.style = "display: none";
                }
            }
        }
    } catch (error) {
        console.error(error);
    }
};

window.setNotificationHeight = function setNotificationHeight(item) {
    var element = document.querySelector('[data-id="' + item.toString() + '"]');
    if (element) {
        //console.log(element);
        var height = element.getBoundingClientRect().height;
        //console.log(height);
        element.style.setProperty("--notification-height", height + "px");
        //console.log(element);
        return height;
    } else {
        //console.log("Not found!");
        return 0;
    }
};

window.setNotificationsContainerHeight = function setNotificationsContainerHeight(element) {
    if (element) {
        var height = element.getBoundingClientRect().height;
        //console.log(height);
        element.style.setProperty("--notifications-container-height", -1 * height + "px");
        return height;
    } else {
        console.error("null object parameter");
        return 0;
    }
};

var animationEventListenerReferences = [];

window.addAnimationEventListener = function addAnimationEventListener(objRef) {
  animationEventListenerReferences.push(objRef);
};

window.removeAnimationEventListener = function removeAnimationEventListener(
  objRef
) {
  var index = findElementIndexById(animationEventListenerReferences, objRef);
  if (index > -1) {
    animationEventListenerReferences.splice(index, 1);
  }
};

window.onAnimationEvent = function onAnimationEvent(event, state) {
  //console.log(event);
  animationEventListenerReferences.forEach((item) => {
    var id = event.target.id;
    var animation = event.animationName;
    if (!id) {
      id = event.target.dataset.id;
    }
    item.invokeMethodAsync("OnAnimationEvent", {
      Id: id,
      AnimationState: state,
      AnimationName: animation,
    });
  });
};

window.onAnimationStartEvent = function onAnimationStartEvent(event) {
  onAnimationEvent(event, 0);
};

window.onAnimationIterationEvent = function onAnimationIterationEvent(event) {
  onAnimationEvent(event, 1);
};

window.onAnimationEndEvent = function onAnimationEndEvent(event) {
  onAnimationEvent(event, 2);
};

window.onAnimationCancelEvent = function onAnimationCancelEvent(event) {
  onAnimationEvent(event, 3);
};

var registeredAnimatedComponents = [];

window.registerAnimatedComponent = function registerAnimatedComponent(element) {
  if (element) {
    registeredAnimatedComponents.push({
      element: element,
      open: false,
    });

    element.addEventListener("animationstart", onAnimationStartEvent);

    element.addEventListener("animationiteration", onAnimationIterationEvent);

    element.addEventListener("animationend", onAnimationEndEvent);

    element.addEventListener("animationcancel", onAnimationCancelEvent);
  }
};

window.unregisterAnimatedComponent = function unregisterAnimatedComponent(
  element
) {
  //console.log('unregisterAnimatedComponent');
  //console.log(element);
};

window.getFontSize = function getFontSize() {
    var style = window.getComputedStyle(document.documentElement, null).getPropertyValue('font-size');
    var fontSize = parseFloat(style);
    return fontSize;
};

var videoEventListenerReferences = [];

window.addVideoEventListener = function addVideoEventListener(objRef) {
    videoEventListenerReferences.push(objRef);
};

window.removeVideoEventListener = function removeVideoEventListener(
    objRef
) {
    var index = findElementIndexById(videoEventListenerReferences, objRef);
    if (index > -1) {
        videoEventListenerReferences.splice(index, 1);
    }
};

window.onVideoEvent = function onVideoEvent(event, state) {
    videoEventListenerReferences.forEach((item) => {
        var id = event.target.id;
        item.invokeMethodAsync("OnVideoEvent", {
            Id: id,
            VideoState: state,
        });
    });
};

window.onVideoCanPlayEvent = function onVideoCanPlayEvent(event) {
    onVideoEvent(event, 0);
};

window.onVideoEndedEvent = function onVideoEndedEvent(event) {
    onVideoEvent(event, 1);
    //console.log('onVideoEndedEvent');
    //console.log(event);
};

window.videoEvent = function videoEvent(event) {
    //console.log('onVideoEvent');
    //console.log(event.type);
    if (event.type == 'pause') {
        //console.log(event);
        if (event.target.error) {
            //console.log(event.target.currentTime + ' of ' + event.target.duration);
            //console.log(event.target.error);
            onVideoEvent(event, 2);
        }
    }
    //if (event.type == 'timeupdate')
        //console.log(event.target.currentTime + ' of ' + event.target.duration);
};

var registeredVideoComponents = [];

window.registerVideoComponent = function registerVideoComponent(element) {
    if (element) {
        registeredVideoComponents.push({
            element: element,
            open: false,
        });

        //element.addEventListener("playing", videoEvent);
        //element.addEventListener("waiting", videoEvent);
        //element.addEventListener("seeking", videoEvent);
        //element.addEventListener("seeked", videoEvent);
        //element.addEventListener("loadedmetadata", videoEvent);
        //element.addEventListener("loadeddata", videoEvent);
        //element.addEventListener("canplay", videoEvent);
        //element.addEventListener("durationchange", videoEvent);
        //element.addEventListener("timeupdate", videoEvent);
       // element.addEventListener("play", videoEvent);
        element.addEventListener("pause", videoEvent);
        //element.addEventListener("ratechange", videoEvent);
        //element.addEventListener("volumechange", videoEvent);
        //element.addEventListener("suspend", videoEvent);
        //element.addEventListener("emptied", videoEvent);
        //element.addEventListener("stalled", videoEvent);

        element.addEventListener("canplay", onVideoCanPlayEvent);
        element.addEventListener("ended", onVideoEndedEvent);
    }
};

window.unregisterVideoComponent = function unregisterVideoComponent(element) {
    var objRefIndex = -1;

    registeredVideoComponents.forEach((item, index) => {
        if (item.element.id == element.id)
            objRefIndex = index;
    });

    if (objRefIndex > -1) {
        element.removeEventListener("pause", videoEvent);
        element.removeEventListener("canplay", onVideoCanPlayEvent);
        element.removeEventListener("ended", onVideoEndedEvent);

        registeredVideoComponents.splice(objRefIndex, 1);

        //console.log('unregisterVideoComponent');
        //console.log(element);
    }
};

window.playVideo = function playVideo(id, seconds) {
    try {
        var element = document.getElementById(id);
        if (!element)
            return;

        element.muted = true;

        var startAt = (typeof seconds === "number" && isFinite(seconds) && seconds > 0) ? seconds : 0;
        if (isFinite(element.duration) && element.duration > 0 && startAt >= element.duration)
            startAt = Math.max(0, element.duration - 0.05);

        var drift = Math.abs((element.currentTime || 0) - startAt);

        // canplay fires again while the clip is already at this position.
        // Seeking from there aborts playback, and play() issued in the same turn loses to that seek.
        if (!element.paused && !element.ended && drift < 0.15)
            return;

        var start = function () {
            var playPromise = element.play();
            if (playPromise !== undefined)
                playPromise.catch(function (error) { console.error(error); });
        };

        if (!element.ended && drift < 0.15) {
            start();
            return;
        }

        var onSeeked = function () {
            element.removeEventListener("seeked", onSeeked);
            start();
        };
        element.addEventListener("seeked", onSeeked);
        try {
            element.currentTime = startAt;
        } catch (e) {
            element.removeEventListener("seeked", onSeeked);
            start();
        }
    } catch (error) {
        console.error(error);
    }
};

window.resetVideo = function resetVideo(id) {
    try {
        //console.log('reset()');
        var element = document.getElementById(id);
        //element.currentTime = 0;
        element.load();
    } catch (error) {
        console.error(error);
    }
};

//
window.getWindowSize = function getWindowSize() {
    return {
        width: window.innerWidth,
        height: window.innerHeight,
    };
};
//
window.getElementBoundingClientRect = function getElementBoundingClientRect(element) {
    if (element) {
        return element.getBoundingClientRect();
    } else {
        console.log("Cannot read getBoundingClientRect of null element.");
        return {
            "x": 0,
            "y": 0,
            "width": 0,
            "height": 0,
            "top": 0,
            "right": 0,
            "bottom": 0,
            "left": 0
        };
    }
};
//
window.scrollListItemIntoView = function scrollListItemIntoView(element) {
    if (element) {
        let parent = element.parentElement;

        let { top: eTop } = element.getBoundingClientRect();
        let { top: pTop } = parent.getBoundingClientRect();

        parent.parentElement.parentElement.scrollTop = eTop - pTop;
    }
};
//
window.scrollElementIntoView = function scrollElementIntoView(element, block) {
    if (element)
        element.scrollIntoView({ block: block || 'center' });
};
//
/*window.scrollDatePickerYear = function scrollDatePickerYear() {
  var items = document.getElementsByClassName('giz-date-picker-year-count active');

  for (var i = 0; i < items.length; i++) {
    items[i].scrollIntoView({ block: 'center' });
  }
};*/
//
window.focusElement = function focusElement(element) {
    element.focus();
};
//
window.setPropByElement = function setPropByElement(element, property, value) {
    element[property] = value;
};
//
/*window.scrollItemToTop = function scrollItemToTop(element) {
  if (element) {
    let parent = element.parentElement;

    let { top: eTop } = element.getBoundingClientRect();
    let { top: pTop } = parent.getBoundingClientRect();

    parent.scrollTop = eTop - pTop;
  }
};*/
//
/*window.getElementScrollSize = function getElementScrollSize(element) {
  if (element) {
    let parent = element.parentElement;

    return {
      width: parent.scrollLeft,
      height: parent.scrollTop,
    };
  }

  return {
    width: 0,
    height: 0,
  };
};*/
//
window.findElementIndexById = function findElementIndexById(list, elementRef) {
    var objRefIndex = -1;

    list.forEach((item, index) => {
        if (item._id == elementRef._id) objRefIndex = index;
    });

    return objRefIndex;
};
//
var globalResizeEventListener;
var globalResizeEventListenerReferences = [];
window.addWindowResizeEventListener = function addWindowResizeEventListener(elementRef) {
    if (!globalResizeEventListener) {
        globalResizeEventListener = window.addEventListener('resize', windowResizeHandler);
    }

    globalResizeEventListenerReferences.push(elementRef);
};
window.removeWindowResizeEventListener = function removeWindowResizeEventListener(elementRef) {
    //not working var index = globalResizeEventListenerReferences.indexOf(elementRef);
    var index = findElementIndexById(globalResizeEventListenerReferences, elementRef);
    if (index > -1) {
        globalResizeEventListenerReferences.splice(index, 1);
    }
};
window.windowResizeHandler = function windowResizeHandler(event) {
    globalResizeEventListenerReferences.forEach(item => {
        item.invokeMethodAsync('OnWindowResizeEvent', { width: window.innerWidth, height: window.innerHeight });
    });
};
//
var globalMouseDownEventListener;
var globalMouseDownEventListenerReferences = [];
window.addWindowMouseDownEventListener = function addWindowMouseDownEventListener(elementRef) {
    if (!globalMouseDownEventListener) {
        globalMouseDownEventListener = window.addEventListener('mousedown', windowMouseDownHandler);
    }

    globalMouseDownEventListenerReferences.push(elementRef);
};
window.removeWindowMouseDownEventListener = function removeWindowMouseDownEventListener(elementRef) {
    //not working var index = globalMouseDownEventListenerReferences.indexOf(elementRef);
    var index = findElementIndexById(globalMouseDownEventListenerReferences, elementRef);
    if (index > -1) {
        globalMouseDownEventListenerReferences.splice(index, 1);
    }
};
window.windowMouseDownHandler = function windowMouseDownHandler(event) {
    globalMouseDownEventListenerReferences.forEach(item => {
        item.invokeMethodAsync('OnWindowMouseDownEvent', { clientX: event.clientX, clientY: event.clientY });
    });
};
//
window.writeLine = function writeLine(message) {
    window.console.log(message);
};

var expansionPanelOperations = [];

window.expansionPanelToggle = function expansionPanelToggle(elementRef) {
    if (elementRef) {
        var expander = elementRef;

        if (expansionPanelOperations[expander]) return;

        if (!expander.classList.contains('expanded')) {
            expander.classList.add('expanded');
            var body = expander.querySelector('.giz-expansion-panel__body');
            var height = body.getBoundingClientRect().height;

            body.style.setProperty('--abh', height + 'px');
            expander.classList.add('expanding');

            var expansionPanelTimeout = setTimeout(
                function () {
                    expander.classList.remove('expanding');
                    expansionPanelOperations[expander] = null;

                    expansionPanelEventListenerReferences.forEach(item => {
                        item.invokeMethodAsync('OnExpansionPanelEvent', { Id: expander.id, IsCollapsed: false });
                    });
                },
                500,
                expander,
            );

            expansionPanelOperations[expander] = expansionPanelTimeout;
        } else {
            var body = expander.querySelector('.giz-expansion-panel__body');
            var height = body.getBoundingClientRect().height;

            body.style.setProperty('--abh', height + 'px');
            expander.classList.add('collapsing');

            var expansionPanelTimeout = setTimeout(
                function () {
                    expander.classList.remove('expanded');
                    expander.classList.remove('collapsing');
                    expansionPanelOperations[expander] = null;

                    expansionPanelEventListenerReferences.forEach(item => {
                        item.invokeMethodAsync('OnExpansionPanelEvent', { Id: expander.id, IsCollapsed: true });
                    });
                },
                500,
                expander,
            );
        }
    }
};
//
/*window.dropSelection = function dropSelection(element) {
  if (element) {
    element.setSelectionRange(100, 100);
  }
};*/
//
window.getInputSelectionRange = function getInputSelectionRange(element) {
    if (element) {
        return {
            selectionStart: element.selectionStart,
            selectionEnd: element.selectionEnd,
        };
    }
};
//
window.setInputSelectionAll = function setInputSelectionAll(element) {
    if (element) {
        element.select();
    }
};
//
window.setInputCaretIndex = function setInputCaretIndex(element, index) {
    if (element) {
        if (element.createTextRange) {
            var range = element.createTextRange();
            range.move('character', index);
            range.select();
        } else {
            element.focus();
            element.setSelectionRange(index, index);
        }
    }
};
//
const focusableElementsSelector = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href]:not([disabled]), [tabindex = "0"]';
//
window.focusPrevious = function focusPrevious(element) {
    if (element) {
        var inputs = document.querySelectorAll(focusableElementsSelector);
        if (inputs.length > 0) {
            for (var i = 1; i < inputs.length; i++) {
                if (inputs[i] == element) {
                    //TODO: A
                    inputs[i - 1].focus();
                    return;
                }
            }
            //If not found already and the selector is correct then the element is the first in the page. Start over again.
            inputs[inputs.length - 1].focus();
        }
    }
};
//
window.focusNext = function focusNext(element) {
    //console.log(element);
    if (element) {
        var inputs = document.querySelectorAll(focusableElementsSelector);
        if (inputs.length > 0) {
            for (var i = 0; i < inputs.length - 1; i++) {
                if (inputs[i] == element) {
                    //TODO: A
                    inputs[i + 1].focus();
                    //console.log(inputs[i + 1]);
                    return;
                }
            }
            //If not found already and the selector is correct then the element is the last in the page. Start over again.
            inputs[0].focus();
            //console.log("start");
        }
    }
};
//
window.focusTrapCheck = function focusTrapCheck(e) {
    if (!(e.key == 'Tab' || e.keyCode == 9)) return;

    var dialog = e.target.closest('.giz-dialog');

    if (dialog) {
        var inputs = dialog.querySelectorAll(focusableElementsSelector);

        if (e.shiftKey) {
            if (document.activeElement == inputs[0]) {
                inputs[inputs.length - 1].focus();
                e.preventDefault();
            }
        } else {
            if (document.activeElement == inputs[inputs.length - 1]) {
                inputs[0].focus();
                e.preventDefault();
            }
        }
    }
};
//
window.focusTrap = function focusTrap(element) {
    if (element) {
        element.addEventListener('keydown', focusTrapCheck);
        element.focus();
    }
};
//
window.focusUntrap = function focusUntrap(element) {
    if (element) {
        element.removeEventListener('keydown', focusTrapCheck);
    }
};

var registeredExpansionPanels = [];

window.registerExpansionPanel = function registerExpansionPanel(elementRef, isCollapsed) {
    registeredExpansionPanels.push({
        element: elementRef,
        isCollapsed: isCollapsed,
    });
};

window.unregisterExpansionPanel = function unregisterExpansionPanel(elementRef) {
    var objRefIndex = -1;

    registeredExpansionPanels.forEach((item, index) => {
        if (item.element.id == elementRef.id) objRefIndex = index;
    });

    if (objRefIndex > -1) {
        expansionPanelEventListenerReferences.splice(objRefIndex, 1);
    }
};

var expansionPanelEventListenerReferences = [];

window.addExpansionPanelEventListener = function addExpansionPanelEventListener(elementRef) {
    expansionPanelEventListenerReferences.push(elementRef);
};

window.removeExpansionPanelEventListener = function removeExpansionPanelEventListener(elementRef) {
    var index = findElementIndexById(expansionPanelEventListenerReferences, elementRef);
    if (index > -1) {
        expansionPanelEventListenerReferences.splice(index, 1);
    }
};

// ─────────────────────── keyboard layout detection ───────────────────────
// The host's input-language service raises no event on an Alt+Shift switch, so the live OS
// layout is read from navigator.keyboard.getLayoutMap() while the shell has focus.
let _layoutWatchTimer = null;
let _layoutWatchLast = null;
let _layoutWatchTick = null;
let _layoutWatchInterval = 800;

// What KeyA, KeyS and KeyO type: enough to tell the script, and Ukrainian ("фіщ") and
// Belarusian ("фіў") from the layouts that share Russian's keys ("фыщ": ru, kk, ky, tt...).
async function _probeLayoutSampleChar() {
    if (!navigator.keyboard || !navigator.keyboard.getLayoutMap) return null;
    try {
        const map = await navigator.keyboard.getLayoutMap();
        const sample = ["KeyA", "KeyS", "KeyO"].map((code) => map.get(code) || "").join("");
        return sample || null;
    } catch {
        return null;
    }
}

function _layoutWatchResume() {
    if (_layoutWatchTimer !== null || _layoutWatchTick === null) return;

    _layoutWatchTick();
    _layoutWatchTimer = setInterval(_layoutWatchTick, _layoutWatchInterval);
}

function _layoutWatchSuspend() {
    if (_layoutWatchTimer === null) return;

    clearInterval(_layoutWatchTimer);
    _layoutWatchTimer = null;
}

window.setupInputLayoutWatch = function setupInputLayoutWatch(dotNetRef, callbackName, intervalMs) {
    window.teardownInputLayoutWatch();

    _layoutWatchInterval = intervalMs || 800;
    _layoutWatchTick = async () => {
        const sample = await _probeLayoutSampleChar();
        if (sample && sample !== _layoutWatchLast) {
            _layoutWatchLast = sample;
            try {
                await dotNetRef.invokeMethodAsync(callbackName, sample);
            } catch {
                window.teardownInputLayoutWatch();
            }
        }
    };

    if (window.GrafitActivity.isFocused) _layoutWatchResume();
};

window.teardownInputLayoutWatch = function teardownInputLayoutWatch() {
    _layoutWatchSuspend();

    _layoutWatchTick = null;
    _layoutWatchLast = null;
};

// The shop lays its cards out in lines of as many as fit its products column at the card's
// smallest width (--giz-shop-card-min); the page caps that by the club's maximum. A line that
// does not fit would wrap inside its chunk and leave a hole after every few cards.
let _shopColumnsObserver = null;
let _shopColumnsElement = null;

window.watchShopColumns = function watchShopColumns(element, dotNetRef, callbackName) {
    window.unwatchShopColumns(_shopColumnsElement);

    if (!element) return;

    _shopColumnsElement = element;

    let reported = 0;

    _shopColumnsObserver = new ResizeObserver(() => {
        const style = getComputedStyle(element);
        const min = parseFloat(style.getPropertyValue("--giz-shop-card-min")) || 180;
        const gap = parseFloat(style.getPropertyValue("--giz-shop-card-gap")) || 16;
        const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const columns = Math.max(1, Math.floor((width + gap) / (min + gap)));

        if (columns === reported) return;

        reported = columns;
        dotNetRef.invokeMethodAsync(callbackName, columns).catch(() => window.unwatchShopColumns(element));
    });

    _shopColumnsObserver.observe(element);
};

window.unwatchShopColumns = function unwatchShopColumns(element) {
    if (_shopColumnsObserver === null || element !== _shopColumnsElement) return;

    _shopColumnsObserver.disconnect();
    _shopColumnsObserver = null;
    _shopColumnsElement = null;
};

// The rail clips and scrolls its quick-launch list, so an item's tooltip is fixed and placed
// beside the item it belongs to, level with its middle, inside the window.
document.addEventListener("mouseover", function placeDockTooltip(event) {
    const item = event.target instanceof Element ? event.target.closest(".giz-left-panel .giz-dock-item") : null;
    const tip = item ? item.querySelector(".giz-dock-item-tooltip-wrapper") : null;

    if (!tip) return;

    const itemBox = item.getBoundingClientRect();
    const railBox = item.closest(".giz-left-panel").getBoundingClientRect();
    const middle = itemBox.top + itemBox.height / 2 - tip.offsetHeight / 2;
    const top = Math.max(8, Math.min(middle, window.innerHeight - tip.offsetHeight - 8));

    tip.style.setProperty("--giz-dock-tip-top", top + "px");
    tip.style.setProperty("--giz-dock-tip-left", railBox.right + "px");
}, true);

// The rail clips, so a section's name is fixed and placed beside its item, level with its middle.
document.addEventListener("mouseover", function placeRailTooltip(event) {
    const link = event.target instanceof Element ? event.target.closest(".giz-left-panel .giz-header__modules-menu-item > a") : null;
    const tip = link ? link.querySelector(".giz-rail-tip") : null;

    if (!tip) return;

    const linkBox = link.getBoundingClientRect();
    const railBox = link.closest(".giz-left-panel").getBoundingClientRect();

    tip.style.setProperty("--giz-rail-tip-top", (linkBox.top + linkBox.height / 2 - tip.offsetHeight / 2) + "px");
    tip.style.setProperty("--giz-rail-tip-left", railBox.right + "px");
}, true);

// The rail clips, so the customer's own apps open fixed beside it, level with their button. The
// place is taken when the button is pointed at or focused, before it can be pressed.
function placeMyApps(event) {
    const button = event.target instanceof Element ? event.target.closest(".giz-left-panel .giz-my-apps__button") : null;

    if (!button) return;

    const box = button.getBoundingClientRect();
    const railBox = button.closest(".giz-left-panel").getBoundingClientRect();
    const host = button.parentElement;

    host.style.setProperty("--giz-my-apps-top", box.top + "px");
    host.style.setProperty("--giz-my-apps-left", railBox.right + "px");
}

document.addEventListener("mouseover", placeMyApps, true);
document.addEventListener("focusin", placeMyApps, true);

// An executable's icon is cut round only when it is a picture with its own background
// (opaque corners, the way most clubs upload them). A drawn icon on transparency is shown
// whole: the --free modifier on the icon box. Load events do not bubble, hence capture.
document.addEventListener("load", function markExecutableIcon(event) {
    const img = event.target;

    if (!(img instanceof HTMLImageElement)) return;

    const parent = img.parentElement;
    const block = parent && ["giz-universal-executable__icon", "giz-active-app-card__image"].find((name) => parent.classList.contains(name));

    if (!block) return;

    const box = parent;

    let free = false;

    try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;

        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(img, 0, 0, size, size);

        const pixels = context.getImageData(0, 0, size, size).data;
        const alpha = (x, y) => pixels[(y * size + x) * 4 + 3];
        const corners = [alpha(1, 1), alpha(size - 2, 1), alpha(1, size - 2), alpha(size - 2, size - 2)];

        free = corners.filter((value) => value < 128).length >= 2;
    } catch (_) {
        free = false;
    }

    box.classList.toggle(block + "--free", free);
}, true);

// Writing direction for the current language.
window.setDocumentDirection = function setDocumentDirection(direction) {
    const value = direction === "rtl" ? "rtl" : "ltr";

    if (document.documentElement.getAttribute("dir") !== value) {
        document.documentElement.setAttribute("dir", value);
    }
};

// ───────────────────────────── accent palette ────────────────────────────
// Every colour the shell has an opinion about derives from one accent. Eight palettes
// are compiled into the stylesheet (src/scss/themes/client/_palette.scss) and chosen by
// the data-accent attribute on <html>; any other colour is derived here, at run time,
// with the same rules, and written onto <html> as the same custom properties. This is
// the single place either is written from.
//
// Where the value comes from, in order:
//   1. The skin's index.html: <html data-accent="blue"> - the skin's default.
//   2. A club's own stylesheet from the Manager (the StyleSheet option, served as
//      style.css): `:root { --giz-palette: green; }` or `:root { --giz-palette: #e11d48; }`.
//      The property is read back off the document once that stylesheet has loaded, so
//      a club changes its colour from the Manager without touching the skin.
//   3. grafitTheme.set(nameOrColour) from anywhere at run time.
(function () {
    const ACCENTS = ["blue", "purple", "red", "orange", "amber", "green", "teal", "pink"];
    const DEFAULT = ACCENTS[0];
    const CUSTOM = "custom";
    const root = document.documentElement;

    // ── colour maths, matching the Sass functions in _palette.scss ──────────
    function clamp01(v) {
        return Math.min(1, Math.max(0, v));
    }

    // "#rgb", "#rrggbb", "rgb(r, g, b)" -> [r, g, b] in 0..255, or null.
    function parseColour(text) {
        const value = String(text || "").trim().replace(/^["']|["']$/g, "").toLowerCase();
        let m = value.match(/^#([0-9a-f]{3})$/);

        if (m) {
            return m[1].split("").map(function (c) { return parseInt(c + c, 16); });
        }

        m = value.match(/^#([0-9a-f]{6})$/);

        if (m) {
            return [0, 2, 4].map(function (i) { return parseInt(m[1].substr(i, 2), 16); });
        }

        m = value.match(/^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/);

        if (m) {
            return [m[1], m[2], m[3]].map(function (n) { return Math.min(255, parseInt(n, 10)); });
        }

        return null;
    }

    function rgbToHsl(rgb) {
        const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const l = (max + min) / 2;
        let h = 0, s = 0;

        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h *= 60;
        }

        return [h, s, l];
    }

    function hslToRgb(h, s, l) {
        h = ((h % 360) + 360) % 360;
        s = clamp01(s);
        l = clamp01(l);
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs((h / 60) % 2 - 1));
        const m = l - c / 2;
        let r, g, b;

        if (h < 60) { r = c; g = x; b = 0; }
        else if (h < 120) { r = x; g = c; b = 0; }
        else if (h < 180) { r = 0; g = c; b = x; }
        else if (h < 240) { r = 0; g = x; b = c; }
        else if (h < 300) { r = x; g = 0; b = c; }
        else { r = c; g = 0; b = x; }

        return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
    }

    function triplet(rgb) {
        return rgb.map(function (v) { return Math.round(v); }).join(", ");
    }

    function css(rgb) {
        return "rgb(" + triplet(rgb) + ")";
    }

    // color.adjust($c, $hue: deg)
    function rotate(rgb, deg) {
        const hsl = rgbToHsl(rgb);
        return hslToRgb(hsl[0] + deg, hsl[1], hsl[2]);
    }

    // color.scale($c, $lightness: -pct%)
    function darken(rgb, pct) {
        const hsl = rgbToHsl(rgb);
        return hslToRgb(hsl[0], hsl[1], hsl[2] * (1 - pct));
    }

    // color.mix(#fff, $c, pct%)
    function lighten(rgb, pct) {
        return rgb.map(function (v) { return 255 * pct + v * (1 - pct); });
    }

    // ── the rules (see _palette.scss: giz-is-red, giz-is-warm, giz-dark, giz-ink) ──
    function isRed(h) { return h >= 340 || h < 12; }
    function isWarm(h) { return h >= 15 && h <= 75; }

    function tokensFor(accent) {
        const h = rgbToHsl(accent)[0];
        const tint = isWarm(h) ? 0.35 : 1;
        const shift = isRed(h) ? 0 : -16;
        const dark = function (l, s) { return hslToRgb(h + shift, s * tint, l); };
        const ink = function (l, s) { return hslToRgb(h - 11, s * tint, l); };
        const inkMain = ink(0.95, 0.30);

        return {
            "--giz-accent": css(accent),
            "--giz-accent-rgb": triplet(accent),
            "--giz-accent-2-rgb": triplet(rotate(accent, isRed(h) ? -8 : -22)),
            "--giz-accent-3-rgb": triplet(rotate(accent, isRed(h) ? 16 : 28)),
            "--giz-accent-deep": css(darken(accent, 0.22)),
            "--giz-accent-deeper": css(darken(accent, 0.45)),
            "--giz-accent-light": css(lighten(accent, 0.18)),
            "--giz-accent-soft": css(lighten(accent, 0.45)),
            "--giz-accent-pale": css(lighten(accent, 0.62)),
            "--giz-on-accent": css(hslToRgb(h + 8, 0.59, 0.08)),
            "--giz-ink": css(inkMain),
            "--giz-ink-rgb": triplet(inkMain),
            "--giz-ink-2": css(ink(0.84, 0.22)),
            "--giz-ink-3": css(ink(0.72, 0.42)),
            "--giz-bg-0": css(dark(0.04, 0.50)),
            "--giz-bg-1": css(dark(0.06, 0.33)),
            "--giz-bg-2": css(dark(0.11, 0.41)),
            "--giz-bg-3": css(dark(0.09, 0.38)),
            "--giz-panel": css(dark(0.12, 0.38)),
            "--giz-tile": css(dark(0.09, 0.26)),
            "--giz-tile-2": css(dark(0.08, 0.30)),
            "--giz-tile-deep": css(dark(0.04, 0.45)),
            "--giz-glass-rgb": triplet(dark(0.17, 0.32)),
            "--giz-glass-2-rgb": triplet(dark(0.08, 0.33)),
            "--giz-scrim-rgb": triplet(dark(0.04, 0.40)),
            "--giz-lock-rgb": triplet(dark(0.13, 0.30))
        };
    }

    let customTokens = null;

    function clearCustom() {
        if (!customTokens) {
            return;
        }

        Object.keys(customTokens).forEach(function (name) {
            root.style.removeProperty(name);
        });
        customTokens = null;
    }

    function applyCustom(accent) {
        const tokens = tokensFor(accent);

        Object.keys(tokens).forEach(function (name) {
            root.style.setProperty(name, tokens[name]);
        });
        customTokens = tokens;
    }

    let current = null;
    let watcher = null;

    function notify() {
        if (!watcher) {
            return;
        }

        watcher.ref.invokeMethodAsync(watcher.method, theme.get()).catch(function () {
            watcher = null;
        });
    }

    const theme = {
        accents: ACCENTS.slice(),

        // The value in force: a palette name, or the colour a club named.
        get: function () {
            return current || root.getAttribute("data-accent") || DEFAULT;
        },

        // A palette name, or any colour ("#e11d48", "rgb(225, 29, 72)"). Returns false
        // for anything else, leaving the shell as it was.
        set: function (value) {
            const wanted = String(value || "").trim().replace(/^["']|["']$/g, "");
            const name = wanted.toLowerCase();

            if (ACCENTS.indexOf(name) >= 0) {
                if (current === name) {
                    return true;
                }

                clearCustom();
                root.setAttribute("data-accent", name);
                current = name;
                notify();
                return true;
            }

            const colour = parseColour(wanted);

            if (!colour) {
                return false;
            }

            if (current === name) {
                return true;
            }

            // No compiled palette matches "custom", so the stylesheet falls back to the
            // default tokens and the inline ones written here win over them.
            root.setAttribute("data-accent", CUSTOM);
            applyCustom(colour);
            current = name;
            notify();
            return true;
        },

        // Tells .NET every accent applied from here on (the club's style.css can load after
        // the shell has started).
        watch: function (dotNetRef, method) {
            watcher = dotNetRef ? { ref: dotNetRef, method: method } : null;
        },

        // Applies --giz-palette and --giz-motion from whatever stylesheets are loaded.
        // Called after the shell starts and again whenever a stylesheet finishes
        // loading, so the club's style.css wins over the skin's default no matter
        // which arrives first.
        sync: function () {
            const computed = getComputedStyle(root);
            const wanted = computed.getPropertyValue("--giz-palette");

            if (wanted) {
                theme.set(wanted);
            }

            // `:root { --giz-motion: on; }` turns the moving background on (_flow.scss).
            const motion = computed.getPropertyValue("--giz-motion");

            if (motion) {
                theme.motion(motion);
            }

            // `:root { --giz-login-wallpaper: always; }` keeps the club's wallpaper behind the
            // sign-in form while someone is at the PC (_layout-login.scss).
            const wallpaper = computed.getPropertyValue("--giz-login-wallpaper");

            if (wallpaper) {
                theme.loginWallpaper(wallpaper);
            }

            // `:root { --giz-login-surface: solid; }` makes the sign-in screen's fields opaque.
            const surface = computed.getPropertyValue("--giz-login-surface");

            if (surface) {
                theme.loginSurface(surface);
            }

            // `:root { --giz-season: newyear; }` turns the New Year mode on (snow.js); without it, off.
            theme.season(computed.getPropertyValue("--giz-season"));

            // `:root { --giz-points-display: none; }` hides points everywhere (_points-display.scss).
            theme.pointsDisplay(computed.getPropertyValue("--giz-points-display"));
        },

        // "none" or nothing: a club without points sees no balance, price, award or way to pay in points.
        pointsDisplay: function (value) {
            const hidden = String(value || "").trim().replace(/["']/g, "").toLowerCase() === "none";

            if (hidden) {
                root.setAttribute("data-giz-points", "none");
            } else {
                root.removeAttribute("data-giz-points");
            }

            return hidden;
        },

        // "newyear" or nothing: snow, frost and the garland (snow.js).
        season: function (value) {
            const on = String(value || "").trim().replace(/["']/g, "").toLowerCase() === "newyear";

            if (on) {
                root.setAttribute("data-giz-season", "newyear");
            } else {
                root.removeAttribute("data-giz-season");
            }

            if (window.grafitSnow) {
                window.grafitSnow.want(on);
            }

            return on;
        },

        // "solid" or "glass": whether the sign-in screen's fields and cards let the picture
        // behind them show through (glass, the default) or stand on the page's own dark tone.
        loginSurface: function (value) {
            const wanted = String(value || "").trim().replace(/["']/g, "").toLowerCase();

            if (wanted === "solid") {
                root.setAttribute("data-login-surface", "solid");
                return true;
            }

            if (wanted === "glass") {
                root.removeAttribute("data-login-surface");
                return true;
            }

            return false;
        },

        // "always" or "idle": whether the club's sign-in wallpaper stays when someone is at the
        // PC, or gives way to the shell's own background as it does by default.
        loginWallpaper: function (value) {
            const wanted = String(value || "").trim().replace(/["']/g, "").toLowerCase();

            if (wanted === "always") {
                root.setAttribute("data-login-wallpaper", "always");
                return true;
            }

            if (wanted === "idle") {
                root.removeAttribute("data-login-wallpaper");
                return true;
            }

            return false;
        },

        // "on" or "off": the moving background behind the sign-in screen and the shell.
        // Off unless asked, so a club that never heard of it pays nothing for it.
        motion: function (value) {
            const wanted = String(value || "").trim().replace(/["']/g, "").toLowerCase();

            if (wanted === "on") {
                root.setAttribute("data-motion", "on");
                return true;
            }

            if (wanted === "off") {
                root.removeAttribute("data-motion");
                return true;
            }

            return false;
        }
    };

    document.addEventListener("load", function (event) {
        if (event.target && event.target.tagName === "LINK") {
            theme.sync();
        }
    }, true);

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", theme.sync);
    } else {
        theme.sync();
    }

    window.grafitTheme = theme;
})();

// ───────────────────────────── activity gate ─────────────────────────────
// The host never clears the WebView's IsVisible when its window goes behind another
// application, so document.hidden stays false and Chromium keeps painting for nobody.
// Focus is the signal. ShellActivityWatcher (.NET) holds a veto and keeps the shell
// awake while a deployment runs. Event driven, at most one pending timeout.

// Long enough that a host-owned window taking focus for a moment does not read
// as leaving, and that entrance animations finish before anything is frozen.
const GRAFIT_IDLE_GRACE_MS = 2000;

let _grafitUnfocused = false;
// Starts closed and is only opened from .NET, so a document with no watcher -
// the notification window - never sleeps.
let _grafitIdleAllowed = false;
let _grafitIdle = false;

let _grafitIdleTimer = null;
let _grafitLastInput = 0;
let _grafitFocusSeen = false;
let _grafitPausedMedia = [];
let _grafitDotNetRef = null;
let _grafitDotNetCallback = null;
const _grafitListeners = [];

function _grafitApplyIdle() {
    const idle = _grafitUnfocused && _grafitIdleAllowed;
    if (idle === _grafitIdle) return;

    _grafitIdle = idle;

    // The attribute is what the stylesheet keys its animation-play-state off.
    // Paused rather than removed: an animation stopped this way resumes from the
    // same frame, so coming back to the shell is not a visible restart.
    if (idle) {
        document.documentElement.setAttribute("data-giz-idle", "1");
    } else {
        document.documentElement.removeAttribute("data-giz-idle");
    }

    // Video keeps decoding whatever CSS says, so it has to be told separately.
    // Only what we paused ourselves is resumed - a clip the shell had already
    // stopped stays stopped.
    if (idle) {
        _grafitPausedMedia = Array.prototype.filter.call(
            document.getElementsByTagName("video"),
            (video) => !video.paused && !video.ended
        );
        _grafitPausedMedia.forEach((video) => {
            try { video.pause(); } catch { /* element gone */ }
        });
    } else {
        const resume = _grafitPausedMedia;
        _grafitPausedMedia = [];
        resume.forEach((video) => {
            try { video.play(); } catch { /* element gone or not playable */ }
        });
    }

    _grafitListeners.forEach((listener) => {
        try { listener(!idle); } catch { /* one bad subscriber must not stop the rest */ }
    });
}

function _grafitSetUnfocused(value) {
    if (value === _grafitUnfocused) return;

    _grafitUnfocused = value;

    // The layout poll follows focus, not sleep: without the keyboard there is
    // nothing to poll for either way.
    if (value) _layoutWatchSuspend(); else _layoutWatchResume();

    // .NET receives the focus answer; it holds the other condition itself.
    _grafitPush(!value);

    _grafitApplyIdle();
}

// The .NET half is reached through an object reference handed over by
// ShellActivityWatcher, the same route every other callback in this shell uses.
// Nothing here depends on it being there: if the shell is not attached - not
// rendered yet, or torn down - the CSS half still does its job.
function _grafitPush(isFocused) {
    if (_grafitDotNetRef === null) return;

    try {
        _grafitDotNetRef.invokeMethodAsync(_grafitDotNetCallback, isFocused).catch(() => { });
    } catch {
        // Reference already disposed on the .NET side.
        _grafitDotNetRef = null;
    }
}

window.attachShellActivity = function attachShellActivity(dotNetRef, callbackName) {
    _grafitDotNetRef = dotNetRef;
    _grafitDotNetCallback = callbackName;

    // Answer straight away - the shell may already be in the background.
    _grafitPush(!_grafitUnfocused);
};

window.detachShellActivity = function detachShellActivity() {
    _grafitDotNetRef = null;

    // No .NET side means no permission to sleep - waking is the safe direction.
    window.setShellIdleAllowed(false);
};

/** Permission to sleep, from ShellActivityWatcher. Withdrawn during a deployment. */
window.setShellIdleAllowed = function setShellIdleAllowed(allowed) {
    allowed = !!allowed;
    if (allowed === _grafitIdleAllowed) return;

    _grafitIdleAllowed = allowed;

    _grafitApplyIdle();
};

function _grafitEvaluate() {
    if (_grafitIdleTimer !== null) {
        clearTimeout(_grafitIdleTimer);
        _grafitIdleTimer = null;
    }

    if (document.visibilityState !== "visible") {
        _grafitSetUnfocused(true);
        return;
    }

    if (document.hasFocus()) {
        _grafitFocusSeen = true;
        _grafitSetUnfocused(false);
        return;
    }

    // Only trust "unfocused" once focus has been seen at least once. In a host
    // where the WebView never receives focus the answer means nothing, and leaving
    // the shell running is the only honest conclusion.
    if (!_grafitFocusSeen) {
        _grafitSetUnfocused(false);
        return;
    }

    const waited = Date.now() - _grafitLastInput;
    if (waited >= GRAFIT_IDLE_GRACE_MS) {
        _grafitSetUnfocused(true);
        return;
    }

    _grafitIdleTimer = setTimeout(_grafitEvaluate, GRAFIT_IDLE_GRACE_MS - waited);
}

// Input is the fallback signal. Mouse and keys can only reach this page while it
// is the window in front, so if focus reporting is ever unreliable the gate still
// opens the moment the customer touches anything.
function _grafitInput(e) {
    _grafitLastInput = Date.now();

    // A click or a keystroke landing here is proof the window can hold focus,
    // whatever hasFocus() says at this instant. Pointer moves are not: they arrive
    // over an unfocused window too.
    if (e && (e.type === "pointerdown" || e.type === "keydown")) _grafitFocusSeen = true;

    if (_grafitUnfocused) _grafitSetUnfocused(false);
}

function _grafitFocused() {
    _grafitFocusSeen = true;
    _grafitEvaluate();
}

window.GrafitActivity = {
    get isActive() { return !_grafitIdle; },
    get isFocused() { return !_grafitUnfocused; },

    subscribe(listener) {
        if (typeof listener === "function") _grafitListeners.push(listener);
    },

    unsubscribe(listener) {
        const index = _grafitListeners.indexOf(listener);
        if (index > -1) _grafitListeners.splice(index, 1);
    },
};

window.addEventListener("focus", _grafitFocused);
window.addEventListener("blur", _grafitEvaluate);
document.addEventListener("visibilitychange", _grafitEvaluate);

["pointerdown", "pointermove", "keydown", "wheel"].forEach((name) => {
    window.addEventListener(name, _grafitInput, { passive: true, capture: true });
});

_grafitEvaluate();

// The club's agreement is read to the end before it is answered: on every scroll the panel learns
// how much is read (--giz-read, 0-100%), and the dialog hears once when the end is reached. A text
// that fits without scrolling counts as read.
window.watchAgreementReading = function watchAgreementReading(text, dialog) {
    if (!text) {
        return;
    }

    const panel = text.closest(".giz-user-agreement-dialog__panel") || text;
    let ended = false;

    if (text._gizReading) {
        text.removeEventListener("scroll", text._gizReading);
    }

    text.scrollTop = 0;

    const update = function () {
        const room = text.scrollHeight - text.clientHeight;
        const read = room <= 2 ? 1 : Math.min(1, text.scrollTop / (room - 2));
        panel.style.setProperty("--giz-read", (read * 100).toFixed(1) + "%");

        if (!ended && read >= 1) {
            ended = true;
            text.removeEventListener("scroll", update);
            dialog.invokeMethodAsync("ReadToEnd").catch(() => {});
        }
    };

    text._gizReading = update;
    text.addEventListener("scroll", update, { passive: true });
    requestAnimationFrame(update);
};

// The agreement's "read to the end" button turns the text a page down.
window.scrollAgreementPage = function scrollAgreementPage(text) {
    if (text) {
        text.scrollBy({ top: text.clientHeight * 0.85, behavior: "smooth" });
    }
};

// Group strips scroll sideways in one row: the wheel glides them, the ends fade and show an
// arrow only where more is hidden, and an item newly pressed is brought into view (a render that
// leaves the same item pressed keeps the row where the guest scrolled it).
window.grafitScroller = {
    attach: function (root) {
        const track = root && root.querySelector(".giz-scroller__track");
        if (!track || root._gizScroller) {
            return;
        }

        const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const state = { track: track, target: 0, frame: 0 };

        state.room = function () {
            return Math.max(0, track.scrollWidth - track.clientWidth);
        };

        state.edges = function () {
            const room = state.room();
            root.classList.toggle("giz-scroller--back", room > 1 && track.scrollLeft > 1);
            root.classList.toggle("giz-scroller--next", room > 1 && track.scrollLeft < room - 2);
        };

        state.from = function () {
            return state.frame ? state.target : track.scrollLeft;
        };

        const glide = function () {
            const left = state.target - track.scrollLeft;
            if (Math.abs(left) < 0.5) {
                track.scrollLeft = state.target;
                state.frame = 0;
                return;
            }
            track.scrollLeft += left * 0.2;
            state.frame = requestAnimationFrame(glide);
        };

        state.go = function (to) {
            state.target = Math.max(0, Math.min(state.room(), to));
            if (calm) {
                track.scrollLeft = state.target;
                return;
            }
            if (!state.frame) {
                state.frame = requestAnimationFrame(glide);
            }
        };

        state.wheel = function (e) {
            let delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (e.deltaMode === 1) {
                delta *= 40;
            } else if (e.deltaMode === 2) {
                delta *= track.clientWidth;
            }
            const from = state.from();
            const to = Math.max(0, Math.min(state.room(), from + delta * 1.2));
            if (Math.abs(to - from) < 1) {
                return;
            }
            e.preventDefault();
            state.go(to);
        };

        track.addEventListener("wheel", state.wheel, { passive: false });
        track.addEventListener("scroll", state.edges, { passive: true });
        state.resize = new ResizeObserver(state.edges);
        state.resize.observe(track);

        root._gizScroller = state;
        window.grafitScroller.reveal(root, true);
    },

    step: function (root, direction) {
        const state = root && root._gizScroller;
        if (state) {
            state.go(state.from() + direction * state.track.clientWidth * 0.7);
        }
    },

    reveal: function (root, instant) {
        const state = root && root._gizScroller;
        if (!state) {
            return;
        }

        state.edges();

        const track = state.track;
        const item = track.querySelector('[aria-pressed="true"]');
        if (!item || item === state.pressed) {
            return;
        }
        state.pressed = item;

        const margin = Math.min(80, track.clientWidth * 0.12);
        const view = state.from();
        const start = item.offsetLeft;
        const end = start + item.offsetWidth;
        if (start >= view + margin && end <= view + track.clientWidth - margin) {
            return;
        }

        const to = start - (track.clientWidth - item.offsetWidth) / 2;
        if (instant) {
            track.scrollLeft = Math.max(0, Math.min(state.room(), to));
            state.target = track.scrollLeft;
            state.edges();
        } else {
            state.go(to);
        }
    },

    detach: function (root) {
        const state = root && root._gizScroller;
        if (!state) {
            return;
        }
        if (state.frame) {
            cancelAnimationFrame(state.frame);
        }
        state.resize.disconnect();
        state.track.removeEventListener("wheel", state.wheel);
        state.track.removeEventListener("scroll", state.edges);
        delete root._gizScroller;
    },
};
