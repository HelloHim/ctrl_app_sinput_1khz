# Ctrl App for the Alpakka SInput 1kHz Firmware

The Ctrl app for the Alpakka, with the settings the [SInput 1kHz firmware](https://github.com/HelloHim/alpakka_firmware_sinput_1khz) adds. It also has new profile tools, quick apply buttons and a few fixes. Everything that differs from the official Ctrl app is listed below.

**Use it online: https://hellohim.github.io/ctrl_app_sinput_1khz/** in Chrome or Edge, with your controller plugged in.

Built on and made for:
- [Input Labs' Ctrl app](https://github.com/inputlabs/ctrl-app): the original app.
- [SInput 1kHz firmware](https://github.com/HelloHim/alpakka_firmware_sinput_1khz): the firmware most of the new options are for.

## Running it yourself
You can skip this and use the online version above. To run it on your own computer you need [NodeJS](https://nodejs.org) and a browser with WebUSB, such as Chrome or Edge. WebUSB only works on https or on localhost.

```
npm ci
npm run build
node serve-local.js
```

Then open http://localhost:4300. On Windows, `start-ctrl.bat` does all of that in one go. For development, `ng serve` renders pages as you change them.

## Profile layers
Each profile has a main layer and two more, α and β. A layer changes only the inputs you edit in it, and everything else works as in the main layer. It needs firmware with layers; with older firmware the app looks as it did before.

<p align="center"><img src="docs/images/profile-layers.jpg" alt="The alpha layer of a profile, with four changed buttons" width="800"></p>

1. In the main layer, give a button one of the new actions in the key picker: **Hold α**, **Hold β**, **Toggle α** or **Toggle β**.
2. Pick a layer with the selector at the bottom right, then change any button, stick, scroll wheel or gyro setting.
3. Changed inputs are highlighted and the rest are faded. 'Use main' puts one back.

Buttons that switch layers work the same in every layer, so there is always a way back. On the controller the front LEDs blink while a layer is on: the profile's own LEDs for α, and the others for β. Layers are included in profile files, export all and reorder.

## Screenshots
Taken from the app running against a simulated controller, so the profile shows demo bindings.

<p align="center"><img src="docs/images/profile-overview.png" alt="The profile page" width="800"></p>

The profile page. The blue chips (L4, R4 and Touchpad touch) are SInput only bindings, the gyro box shows a blue 'SInput' note when SInput gyro is on, the right stick is round, and the button timing block is on the right.

<table>
<tr>
<td align="center" valign="top"><img src="docs/images/gyro-settings.png" alt="Gyro settings" width="240"><br><b>Gyro settings</b><br>SInput gyro, mouse gyro space and RWS.</td>
<td align="center" valign="top"><img src="docs/images/stick-deadzone.png" alt="Stick settings" width="240"><br><b>Stick settings</b><br>Quick apply and separate X and Y deadzone.</td>
<td align="center" valign="top"><img src="docs/images/turbo.png" alt="Turbo" width="240"><br><b>Turbo</b><br>On every button page.</td>
</tr>
</table>

**SInput buttons.** The picker strip for the SInput only buttons.

<p align="center"><img src="docs/images/sinput-picker.png" alt="The SInput picker strip" width="696"></p>

<table>
<tr>
<td align="center" valign="top"><img src="docs/images/export-all.png" alt="Export all profiles" width="360"><br><b>Export all profiles</b></td>
<td align="center" valign="top"><img src="docs/images/reorder-profiles.png" alt="Reorder profiles" width="320"><br><b>Reorder profiles</b></td>
<td align="center" valign="top"><img src="docs/images/scroll-cooldown.png" alt="Scroll wheel cooldown" width="240"><br><b>Scroll wheel cooldown</b></td>
</tr>
</table>

## What it adds

### SInput
| Addition | Details |
|---|---|
| **SInput mode and bindable SInput buttons** | Pick SInput as the controller mode. Left and Right Paddle 1 and 2 (named L4, L5, R4 and R5 after the Steam Controller grips), Touchpad click, Touchpad touch and Misc 1 to 4 can be bound to any button from a compact picker strip. Each misc button has a note for what it usually is on a controller, and the touchpad keys show their SDL name (Touch is Misc 5). |
| **Blue SInput bindings** | SInput only buttons are drawn in sky blue in the profile view, the picker and the side panel, so you can see which bindings are ignored outside SInput mode. |
| **Bindable touch surface** | The hexagon below the A button is now a button like any other, with every action type, including the SInput buttons. |
| **SInput gyro per profile** | An Enabled box turns the SInput gyro on or off for the profile. 'Match gyro engage button', shown while it's enabled, sends it only while the gyro mode has gyro active. A blue 'SInput' note on the gyro box shows when it's on, and a help popup warns that running it together with the mouse gyro can lower the polling rate. |

### Gyro and mouse sensitivity
| Addition | Details |
|---|---|
| **Mouse sensitivity in counts per 360, up to 72,800** | The three presets are set in counts per 360 degrees, in steps of 100, with the equivalent DPI beside each. A multiplier of 1.0 (800 DPI) is 14,564.73 counts per 360. Holding plus or minus speeds up the longer you hold it. The old coarse value is still sent, so the official firmware keeps working. |
| **Gyro axis sensitivity as RWS, 0.10 to 16.00** | Each gyro axis is a plain number with two decimals, in steps of 0.05. Set the global mouse sensitivity to the game's counts per 360, and the number is the real world sensitivity, 1:1 at 1.00. The help popup explains how to calibrate it. |
| **Vertical gyro: absolute or relative to horizontal** | The vertical axis has two rows. 'Absolute Vertical' goes up to three decimals, and 'Relative to Horizontal' keeps a ratio to the horizontal value. The row you click is the one you edit, and the other follows it live. |
| **Gyro rows in the gyro settings** | The same horizontal and vertical rows are in the gyro settings cog, so both can be changed from one place. |
| **Mouse gyro mode: Local, World, Player or Off** | Local follows the controller's own axes, using the gyro bindings. World follows gravity. Player looks up and down like Local, and turns by combining yaw and roll, using gravity only for the direction. World and Player follow [GyroWiki](https://gyrowiki.jibbsmart.com/blog:player-space-gyro-and-alternatives-explained), always move the mouse, and share Invert X and Invert Y, set in the sidebar or by clicking the X and Y cards in the gyro box. Off unbinds the mouse gyro and turns World and Player off. SInput gyro isn't affected. The firmware corrects drift in all three modes, and in SInput gyro, so there is nothing to set. |
| **Gyro quick apply** | In Local, one click sets the mouse gyro axes: Yaw, Roll or Both (yaw and roll together). Pitch is bound by all three presets. The gyro mode isn't touched. |

### Thumbsticks
| Addition | Details |
|---|---|
| **Stick quick apply** | One click sets a stick's mode and rebinds its four directions. Left stick: Stick or WASD. Right stick: Stick, Mouse or Flick. Clear unbinds all four directions. Sensitivity and deadzones aren't touched. |
| **Mouse sensitivity in degrees per second, 10 to 6400** | The stick mouse sensitivity can be set in degrees per second, which turns the same amount in every game, or in pixels per second, which doesn't. The row you click is the one you edit, and the other follows. New profiles start at 1080 degrees per second. |
| **Separate X and Y deadzone** | A checkbox under 'Override global deadzone' gives the stick one deadzone for X and another for Y. |
| **Flick stick RWS up to 16** | The value was sent as one byte and wrapped at 12.8. It's sent as 16 bit now, so the whole 0.05 to 16 range works. |
| **Flick stick pixels per 360, up to 32,000** | Up from 25,000, also sent as 16 bit. Picking Rotation now sets the flick time to 100ms and the pixels per 360 to 30,000 if they're still at their defaults. |

### Buttons and scroll wheel
| Addition | Details |
|---|---|
| **Turbo** | A toggle at the bottom of every button page, 'Repeat every 200 ms'. It presses and releases the button's actions while held. It's not on the scroll wheel or the gyro axes. |
| **Button timing per profile** | A block on the profile page with three fields: double press, long press and very long press, in milliseconds. Defaults are 160, 160 and 2000. A link resets just these three. Double press goes from 50 to 1000, long press from 50 to 2000, and very long press from 500 to 10,000. |
| **Scroll wheel cooldown** | A cog box next to the scroll wheel with a 'Cooldown (200 ms)' checkbox. When it's on, a flick counts as one action. |

### Profiles
| Addition | Details |
|---|---|
| **Export all profiles** | A link under the profile list. Tick the profiles you want, and they're read in the background with a progress note in the corner, so you can keep using the app. The result is one zip, `alpakka-profiles-YYYY-MM-DD.zip`, with files named like `01 - FPS Fusion.ctrl`. |
| **Reorder profiles** | A link under 'Export all profiles'. Drag profiles or use the arrows, then press Apply. Profile switching actions are rewritten to follow the profile they pointed to, so a button that switched to profile 5 still does. Nothing is written until Apply, and the app is locked while it runs. |
| **Round right stick in the picture** | The profile picture shows a round right stick instead of the square switch, and the right stick direction icons below it are circles. |

### Loading and connection
| Addition | Details |
|---|---|
| **Faster profile loading** | A missed reply is asked for again after 150ms, not after the 500ms timeout. A reply is only accepted for the section that was asked for, so a late reply can no longer fill in the wrong label. |
| **Requests queued** | Reads and writes to the controller go one at a time, so overlapping requests can't mix up their replies. Export all and reorder rely on this. |
| **Load time in the console** | The browser console shows how long each profile took to load, and warns when a reply is missed. |

## Firmware
Most of the new options are stored in spare bytes of the profile, and only the [SInput 1kHz firmware](https://github.com/HelloHim/alpakka_firmware_sinput_1khz) reads them. The official firmware ignores them, and everything else in the app works with it. Saving a button, a stick or the profile name from the official Ctrl app clears the new settings in that section.

## Things to know
- The app only reads a profile when you open it, as the official one does.
- Profile files with layers keep them in records that older apps and firmware ignore.
- Profile files now include the scroll wheel cooldown, the letter stick tables, the macros, and the inner and outer rings of the right stick. Inputs missing from an older file are cleared when it's loaded.
- It builds and passes its automated tests. Some of the newer features, including export all, reorder profiles and button timing, haven't been tried much against a real controller yet, so please open an issue if something misbehaves.

## Credits
- [Input Labs](https://github.com/inputlabs/ctrl-app), the original Ctrl app.

All code remains under the GPL-2.0 licence, as upstream.

---

# Ctrl app

*Configuration app for Input Labs controllers, accessible at [ctrl.inputlabs.io](https://ctrl.inputlabs.io)*

## Project links
- [Alpakka Manual](https://inputlabs.io/devices/alpakka/manual).
- [Alpakka Firmware](https://github.com/inputlabs/alpakka_firmware).
- [Alpakka PCB](https://github.com/inputlabs/alpakka_pcb).
- [Alpakka 3D-print](https://github.com/inputlabs/alpakka_case).
- [Ctrl app](https://github.com/inputlabs/ctrl).
- [Roadmap](https://github.com/orgs/inputlabs/projects/2/views/2).

## Dependencies

- [NodeJS](https://nodejs.org)
- `npm ci`

## Commands

- `ng serve` - To dynamically render pages while developing.
- `ng build` - To build a deployable production version.
- `ng test` - To run the tests (needs Chrome).
