## Vitrine

Controls [Vitrine](https://github.com/silvansan/Vitrine) guest media on vMix through the Vitrine agent on the vMix PC. Companion works like the back tablet.

### Setup

1. On the vMix PC, open the Vitrine settings page (tray icon → **Settings**, or `http://127.0.0.1:8090/companion`).
2. Under **Integrations (Bitfocus Companion)**, click **Create API key** and copy the key (shown once).
3. In this module: agent address (`127.0.0.1` if Companion runs on the vMix PC), port `8090`, and the key.
   If Companion runs on another PC, the agent has to listen on the LAN (`"listen": "0.0.0.0:8090"` in the agent's connection settings).

### Guests and files

Guests are numbered like the chips on the tablet (1 = first guest of the current service). Files are numbered in the guest's order, counting only files that are already on the vMix PC.

- **Select guest** picks the guest for the file buttons (guest number, next, previous).
- **Toggle file** works like a tap on the tablet: live, tap again → back to the default input. Guest `0` means the selected guest.
- **Take file** always puts it live. Videos and audio start from the start or where they were stopped (Resume).
- **Clear screen**, **Stop audio**, **Play / pause**, **Play from the start**, **Skip forward / back**, **Go to time**, **Jump to marker**, **Add marker here**.
- **Show guest on the pulpit tablet** and **Pulpit tablet: go to page**.

Presets: _Guests_ (a row of guest buttons), _Files of the selected guest_ (the file's picture with its name and length below, the strip under the picture red while live and orange while being sent), _Files of the selected guest (text only)_ (the older text buttons, from `slot_N_label`), _Screen_ (Clear screen, Now live), _Video and audio_, _Markers_, _Pulpit tablet_.

### Scrolling (more guests or files than buttons)

The guest and file buttons show part of the list at a time. **◀ / ▶** buttons (presets in _Guests_ and _Files of the selected guest_, action **Scroll the guest or file buttons**) move it back or forward; they turn blue when there is more that way and show which ones are shown (e.g. `5-8/12`). Each arrow has its own **Buttons to scroll** number, so with 4 file buttons in a row you can make ▶ scroll by 4, or by 1. Leave it at 0 to use the connection setting _The ◀ / ▶ buttons scroll by_: a whole page (default, the last page can be part-filled) or one row of 3–8 buttons (the last file then lands on the last button). How many buttons show at once comes from the file buttons you actually placed on a page (the highest file number with guest `0`), so with 8 files and 4 file buttons the arrows scroll; without such buttons it is the _File variables/presets_ setting. Choosing another guest starts their files at the beginning. With guest `0`, the file number in **Toggle file**, **Take file** and the file feedbacks counts from the first button shown, so file button 1 is the first file in view; with a guest number it is always that file. Guest buttons use **Select guest → Guest button on the current guest page**. Variables: `file_range`, `file_first`, `file_last`, `file_total`, `file_page`, `file_pages` and the same for `guest_…`.

Two Stream Decks with different layouts (e.g. a small one at the front, a big one at the back): add the Vitrine connection twice, one per deck, each with its own button counts and scrolling. Each keeps its own selected guest and scroll position.

### Guests asking for control

A guest can ask from their phone to show their own files (the back tablet shows _Give control_ / _Decline_). The _Control requests_ presets do the same on the Stream Deck: the button turns red with the guest's name while they wait; **press** gives control (until midnight), **hold for 1 second** declines. Request 1 is the oldest one waiting. _Take control back from all guests_ is green while a guest has control. Actions **Answer a guest asking for control** and **Take control back from guests**; feedbacks **A guest is asking for control** and **A guest controls the screen from their phone**; variables `request_count`, `request_N_name`, `request_N_label`, `control_count`, `control_names`.

### Pictures on the file buttons

The **File picture** feedback puts the picture of a file (photo, video frame or audio card) on a button. **Text on picture buttons** in the connection settings chooses how the file presets look:

- _Name, one line under the picture_ (default)
- _Length and name, two lines under the picture_
- _Name over the whole picture_ (picture slightly darkened)
- _No text, only the picture_

Under the picture, the strip turns red while the file is live and orange while it is sent; with the whole picture, a thin frame around it does. The feedback's _Layout_ can also be set per button; _As set on the connection_ follows the setting (buttons made with v0.2.0 do too). On buttons made with an older version of this module, add the feedback (same guest and file number as the button) or drag the preset again. Pictures need a Vitrine agent newer than 0.2.0 on the vMix PC; with an older agent the buttons stay text-only and the log says to update it.

### Updates

Companion can't update a module that was imported as a package, so the module checks GitHub itself (at start and every 6 hours, from the Companion computer). When a newer version is out, the connection shows **Update available: vX.Y.Z** in the Connections list, the log says where to download it, `module_update_available` becomes `true` and the _Module_ preset turns yellow. Download the `.tgz` from the release page (or `https://<your server>/download/companion`) and import it under **Modules → Import module package**. Untick _Tell me when a new version of this module is out_ in the connection settings to stop the checks.

### Variables

`live_kind` is `none`, `photo`, `video` or `audio` (audio also when it plays behind the default input). Others: `live_name`, `live_guest`, `live_guest_name`, `live_file`, `sent_count`, `sent_kind`, `sent_name`, `sent_guest`, `sent_guest_name`, `sent_file`, `on_screen_kind`, `audio_playing`, `playing`, `paused`, `position`, `duration`, `time_left`, `time_left_s`, `marker_count`, `marker_1`…`marker_8`, `guest_1`…, `selected_guest`, `selected_guest_name`, `slot_N_name`, `slot_N_kind`, `slot_N_label`, `slot_N_duration`, `slot_N_caption`, `pulpit_guest`, `pulpit_guest_name`, `service_name`, `connected`, `vmix_ok`, `module_version`, `module_latest`, `module_update_available`.

### Do something every time a tile is sent

Every time a file is sent to the projector, from a tablet, a guest's phone or a Stream Deck, the feedback **A file was just sent to the projector** is true for half a second. It also fires when another file follows, or the same file is sent again. Use it to start anything Companion can do, for example a vMix overlay:

1. **Triggers → Add trigger**.
2. Event: **On condition becoming true**.
3. Condition: **Vitrine: A file was just sent to the projector**. _Kind_ limits it to photos, videos or audio, _Guest number_ to one guest.
4. Actions: whatever should happen, e.g. your vMix connection's overlay action.

It fires once the file is live in vMix, not when a send fails. To undo it when the screen goes back to the default input, add a second trigger with the same event and the condition **Vitrine: What is live** = _Nothing (default input)_.

The actions can use what was sent: `sent_name`, `sent_kind`, `sent_guest`, `sent_guest_name`, `sent_file`; `sent_count` goes up by one each time.

### Lights and mics with triggers

Example: dim the lights and open the playback channel on the Wing while a video plays.

1. **Triggers → Add trigger**, event **On variable change** for `$(vitrine:live_kind)`.
2. Condition: **Internal: Variable: Check value** `$(vitrine:live_kind)` = `video`.
3. Actions: your DMX/lighting module (e.g. recall a scene) and your Behringer Wing module (e.g. unmute the playback channel).
4. A second trigger for `none` restores the lights and mutes the channel again.

Use the `time_left_s` variable to fade lights up a few seconds before a video ends.
