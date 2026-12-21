# When to ask for web push: engagement timing (2026-12-21)

Short note for the soft-ask sheet's general moment (spec 10 "Notification soft-ask sheet"). Searched 2026-12-21.

**What the sources agree on**

- Never ask on the first page load; ask after the visitor has seen the value, with a custom "soft ask" first so the browser's one-shot question is spent on people who chose it. A "Block" is effectively permanent. ([web.dev Permission UX](https://web.dev/articles/push-notifications-permissions-ux), [Braze soft push prompt](https://www.braze.com/docs/developer_guide/platform_integration_guides/web/push_notifications/soft_push_prompt/), [OneSignal opt-in rates](https://onesignal.com/blog/boost-your-web-push-opt-in-rates/))
- Contextual or engagement triggers beat fixed clocks; vendors report soft asks lift opt-in 2-3x versus the cold prompt (vendor claims, directional). ([SendPulse](https://sendpulse.com/blog/push-notification-best-practices), [Plotline](https://www.plotline.so/blog/web-push-notification-best-practices))
- Cap the asks (e.g. once per 7 days, at most 3). ([Airship](https://www.airship.com/blog/mobile-app-marketing-how-to-series-getting-the-opt-in)); measure shown -> soft-accepted -> OS-granted separately ([DEV](https://dev.to/pykero/when-to-ask-for-push-notification-permission-and-when-not-to-42a3)).
- Chrome quietly demotes sites with very low grant rates (lowest 5%) or users who denied three prompts in 28 days; grant rates are 12% desktop, 23% Android on average, and the guidance is "no prompt without context or right after landing". ([Chromium blog](https://blog.chromium.org/2020/01/introducing-quieter-permission-ui-for.html), [USENIX Security 21](https://www.usenix.org/conference/usenixsecurity21/presentation/bilogrevic), [CrUX data](https://developer.chrome.com/blog/notification-permission-data-in-crux))

**Not found:** no public source documents Flipkart, Myntra, Amazon.in, Meesho, Nykaa or Swiggy/Zomato web thresholds, and no independent study isolates page-count or time-on-site effects (OneSignal: "A/B test your own traffic"). So the numbers below are a conservative judgement, not a measured fact.

**Default chosen:** signed-in customer, browse pages only, at least **3 page views and 60 s of visible-tab time** in the session, or a **second session within 7 days with at least 2 page views**. Both numbers are admin settings (`notifications.push_softask_general_min_pages`, `..._min_seconds`) so they can be tuned from the `push_softask_*` funnel. Sharing one snooze with the value moments (14 days, then 90 days after 2 "Not now") keeps our accept rate high and keeps Chrome from demoting us.
