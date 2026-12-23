# Notices

This project is unofficial and independent. It is neither endorsed nor supported by Roberts Space Industries or Cloud Imperium Games.

Star Citizen®, Roberts Space Industries® and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC. No trademark rights are granted.

## Third-party material

| Material | Where | Owner and terms |
| --- | --- | --- |
| Game Telemetry API `.proto` files | `proto/sc/game/telemetry/v1/` | Cloud Imperium Games, from [cig-oss/sc-stardeck-plugin](https://github.com/cig-oss/sc-stardeck-plugin). Star Citizen Developer Terms and Licence, see `proto/LICENSE-StarCitizen-Developer-Terms.txt`. Free, non-commercial Star Citizen projects only. |
| Fallback list of game action ids | `src/shared/actions-fallback.json` | Cloud Imperium Games, from the same repository and terms. The live list from the game replaces it when the game is running. |
| Star Citizen UI icons | `src/renderer/icons/` | Cloud Imperium Games, from `tools/sc-icons` in the same repository. See `src/renderer/icons/LICENSE.md`: only in free software for Star Citizen or Squadron 42, keep the notice, no paywall (donations are fine), no implied endorsement. |
| js-openctm and LZMA decoder | `vendor/openctm/` | Juan Mellado, MIT licence, see `vendor/openctm/LICENSE-js-openctm.txt`. OpenCTM format by Marcus Geelnard, see `vendor/openctm/LICENSE-OpenCTM.txt`. |
| Stream Deck SDK (`@elgato/streamdeck`) and `ws` | bundled into the Stream Deck plugin; `ws` is also in the app | Corsair Memory Inc. and the ws authors, MIT licence. Stream Deck is a trademark of Corsair. The plugin's own icons were drawn for this project. |
| Montserrat, Bai Jamjuree, JetBrains Mono fonts | bundled by `@fontsource` packages | SIL Open Font License 1.1. |

## Ship models

Ship holograms are made on the player's own PC from the 3D models that the RSI website's holo-viewer serves. This download is off until the player turns it on. The app then downloads a model only when that ship is flown, and keeps the picture it draws in the player's own app data folder. This project does not include or redistribute any ship art.
