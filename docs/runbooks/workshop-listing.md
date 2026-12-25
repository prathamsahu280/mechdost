# Showing a workshop to customers

For staff, since 2026-12-25. A workshop is on the public page only when three things are true: it is published, its location is checked, and it is not paused. An approval alone does none of the three. The screens say whose turn it is.

## The two workshops approved before 25 December

Both came from applications without an address and without a place on the map. They stand in **Admin → Partners** with the mark "No location yet". Their address reads "PIN 492001" and their pin is the centre of that PIN code.

**Way 1: the owner sends it (nothing for you to type).**

1. After the release, the worker tells both owners by itself, in the daytime: a notice in their account, and an email if their address is confirmed. WhatsApp goes out only when Meta has approved `workshop_add_location` **and** the event is switched on (`whatsapp-templates.md`, "Workshop without its location").
2. The owner stands at the workshop and sends a location in the MechDost WhatsApp chat, or presses "Add on website" and does it in the workshop portal, under "Finish your listing".
3. You get the notice "A workshop asks for a change". Home shows "Workshop changes to approve".

**Way 2: you have the address and the location already, for example from a call.**

1. **Admin → Partners**, open the workshop, **Edit**.
2. Write the address. Put in latitude and longitude. In Google Maps, a long press on the place shows both numbers.
3. Do not tick "location verified" or "published" here. **Save.** Continue with "Check and show" below.

## Check and show

Open **Admin → Partners**, choose the workshop, and read the box "Not shown to customers".

1. **"Waiting for you: check the location"** → **Look at the location.** Orange is the place the owner sent, the other pin is the one the workshop has now (dark, or white in the dark theme). Compare it with the address, which stands above the map. **Approve** moves the pin and nothing else. **Turn down** asks for a reason; the owner reads it word for word.
2. **"Waiting for you: is the pin right?"** → **Mark location as checked.** Press it only when you are sure, for example after a call: customers see "Verified" from then on.
3. **"Ready to be shown"** → **Show to customers.** The workshop appears on /workshops within a minute, and its owner is told.

If the address is still missing in step 1 or 2, the box says "No address yet". The workshop can be shown without it, but customers then read "PIN 492001". Ask for it first.

## When something does not fit

| You see                                                   | Why                                                          | Do                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| "Waiting for the owner", and nothing to press             | nothing was sent yet                                         | call the owner, or way 2                                 |
| "This request changed meanwhile"                          | the owner sent a newer place while you looked                | open it again                                            |
| Shown, but customers do not find it                       | the workshop is set to busy, paused, or more than 25 km away | the marks on its card; the customer's PIN code           |
| The owner sent a location on WhatsApp and nothing arrived | another number than the one of the account, or two workshops | they got an answer that says so; they can use the portal |
| The owner got no email                                    | the address of the account is not confirmed                  | the notice in the account is there; call                 |

The owners are asked three times at most: at once, after 3 days, after 10 days. It stops as soon as the place was sent. Switch: Admin → Settings → Notifications, "Remind owners of a workshop without a location".
