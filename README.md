# ZTE F8648P Multi-WiFi Enabler

![ZTE F8648P Multi-WiFi Enabler](banner.png)

A small, private Brave/Chrome (Manifest V3) extension for the **ZTE ZXHN F8648P**
XGS-PON ONT as shipped by some ISPs, where the `user`-level web GUI only exposes
the two main networks (SSID1 / SSID5) and hides the other SSID slots.

The extension does **not** use any exploit. It drives the router's **own web API**
using **your already-logged-in session** — the same requests the GUI itself sends,
just for the slots the GUI doesn't draw a form for. If the backend authorises your
account for a given action, it works; if it doesn't, nothing happens.

## Features

- **Multi-WiFi** — enable an extra SSID (slots AP2–AP4 on 2.4 GHz, AP6–AP8 on
  5 GHz) by cloning the security settings of your main network and giving it a new
  name + password.
- **Guest WiFi** — create a guest network on a spare slot with **SSID Isolation**
  (clients can't reach each other or the LAN) plus a max-clients limit — even when
  the ISP ships the Guest WiFi page empty with no "add" button. Built from the
  page's blank template and pointed at the chosen slot.
- **Login password** — change the web-login password from a simple form.
- **Preview first** — every action has a dry-run that shows the exact request
  (secrets masked) and the fields it detected, *without sending anything*.

## Install (unpacked)

1. Download/clone this repo into a folder.
2. Open `brave://extensions` (or `chrome://extensions`).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the folder.

If your router's admin page is on an address not already listed, add it to
`host_permissions` in `manifest.json` and reload the extension.

## Use

1. Log into the router and open the relevant page:
   - *Multi-WiFi* → the **WLAN SSID Configuration** page.
   - *Guest WiFi* → the **Local Network → WLAN → Guest WiFi** page (expand the section).
   - *Login password* → the **User Management / Login Password** page.
2. Keep that tab active and click the extension icon.
3. Fill the fields, click **Preview** to inspect the request, then **Fire** /
   **Apply**. The response is shown in the output box.

## How it works

Each action injects a small function into the active router tab (in the page's own
JS context). For the Wi-Fi action it sets the fields on the cloned SSID form,
points its instance id at the target slot, then calls the page's **own**
`hiddenValueChangeByCustom` transform and `InitialPostData` serializer — the exact
code the Apply button runs — so every required field (including id-only hidden
fields like `WebSecType`) is present and encoded correctly. It then appends the
session token (`_sessionTmpToken`) and the page's integrity signature (the `Check`
header, `asyEncode(sha256(body))`, when the firmware's `IntegCheck` is on) and POSTs
to the page's own handler URL with `credentials: include`. In short, it issues the
identical request the GUI would, for a slot the GUI doesn't draw a form for.

A safety guard reads the serialized `_InstID` back and refuses to send if it isn't
the chosen extra slot, so the action can never overwrite the main SSID.

The Multi-WiFi action targets a different AP instance (e.g. `DEV.WIFI.AP2`) than
your main network, so a malformed request cannot overwrite your primary SSID.

## Notes & limitations

- Enabling an extra SSID is a per-AP write your account may be allowed to make.
  **SSID isolation / guest-network separation** is often gated behind the ISP's
  admin account and may not be settable from the `user` account even if the SSID
  itself enables.
- Field detection for the password page is heuristic (name/id hints with an
  order-based fallback). **Always Preview** and check `detectedFields` before
  applying.
- This is tested against a specific firmware's page layout. Other builds may name
  fields or endpoints differently; use the "manual POST URL" field if auto-detect
  fails.

## Scope

For use on **your own router** with **your own credentials**. No credentials,
tokens, or device identifiers are stored or transmitted anywhere except to your
own router over your LAN.

## Credits

Built by [idzanhr](https://github.com/idzanhr), with pair-programming help from
**Claude** (Anthropic) — see [CONTRIBUTORS.md](CONTRIBUTORS.md).

## License

[MPL-2.0](LICENSE)
