<p align="center">
  <img src="public/icon.png" alt="PromptHound" width="112">
</p>

<h1 align="center">PromptHound</h1>

<p align="center">
  <b>Find out how an AI image was made.</b><br>
  Drop an image and get its prompt, settings, base model and LoRAs, then keep the ones you like in a searchable library.
</p>

<p align="center">
  <a href="https://github.com/Kisaragi000/PromptHound/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Kisaragi000/PromptHound?color=F59A22&label=release"></a>
  <a href="https://github.com/Kisaragi000/PromptHound/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Kisaragi000/PromptHound/ci.yml?branch=main&label=checks"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20%7C%20Linux-3b82f6">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-22c55e"></a>
</p>

<p align="center">
  <a href="https://github.com/Kisaragi000/PromptHound/releases/latest"><b>⬇ Download for Windows or Linux</b></a>
</p>

<p align="center">
  <img src="docs/images/result.jpg" alt="PromptHound showing the prompt, settings and LoRAs of an image" width="860">
</p>

## What it does

- **Reads the recipe from the image**: positive and negative prompt, sampler, steps, CFG, seed, size, base model and LoRAs with their weights.
- **Identifies the models**: LoRAs and checkpoints are matched by hash and Civitai id (exact), using a built-in offline catalog (about 15,000 entries) first and Civitai second. A name match is the last resort and is labeled as one.
- **Keeps a library**: folders, favorites, up to five images per prompt, grid and table views, side-by-side comparison and search.
- **Makes sharing easy**: copy the prompt as A1111 syntax, ComfyUI text or plain text, or save a clean image card with everything on it.

<p align="center">
  <img src="docs/images/library.jpg" alt="The Prompt Library" width="425">
  <img src="docs/images/image-card.jpg" alt="A saved image card" width="425">
</p>

## Install

Get the latest files from the **[Releases page](https://github.com/Kisaragi000/PromptHound/releases/latest)**.

### Windows (10 or 11, 64-bit)

| File | Use it when |
| --- | --- |
| `PromptHound-Setup-<version>.exe` | You want a normal install. It needs no administrator rights, adds a Start menu entry and **updates itself**. |
| `PromptHound-<version>-Portable.exe` | You want a single file that runs from anywhere. It does not update itself. |

**Windows says "Windows protected your PC"?** PromptHound is not code-signed yet (a signing certificate costs money), so Windows SmartScreen warns about every new download. Choose **More info**, then **Run anyway**. The installers are built by GitHub Actions from the source in this repository (`.github/workflows/release.yml`).

**Updates:** the installed version checks GitHub for a newer release when it starts and every few hours, downloads it in the background and shows **Restart to update**. If you ignore it, it is installed the next time you close the app.

### Linux (64-bit)

| File | Use it when |
| --- | --- |
| `PromptHound-<version>.AppImage` | You want one file that runs on almost any Linux. Make it executable (right-click > Properties > "Allow executing", or `chmod +x PromptHound-*.AppImage`), then double-click it. It **updates itself** like the Windows installer. |
| `PromptHound-<version>-amd64.deb` | You use Ubuntu, Linux Mint, Debian or Pop!_OS and want a normal install with a menu entry. Install it with `sudo apt install ./PromptHound-<version>-amd64.deb`. PromptHound then appears under **Open With** when you right-click an image. When a new version is out, the app says so and links to the Releases page. |

**The AppImage does not start?** AppImages need FUSE 2, which newer Ubuntu versions leave out. Install it once: `sudo apt install libfuse2t64` (Ubuntu 24.04 and newer) or `sudo apt install libfuse2` (Ubuntu 22.04). The .deb does not need it.

## Supported images

| Source | What you get |
| --- | --- |
| Automatic1111, Forge, SD.Next | Everything, including LoRAs from `<lora:...>` tags and Civitai resource lists |
| ComfyUI | The prompt that reaches the sampler (the graph is traced), plus settings and LoRAs. Images from online models used inside ComfyUI, such as Gemini, give their prompt too |
| SwarmUI, Fooocus, InvokeAI, Draw Things, Easy Diffusion | Prompt, settings and LoRAs |
| NovelAI | Prompt with each character's own prompt, and settings |
| Midjourney | The prompt with its `--parameters`, when the download includes it |
| Civitai images and links | Paste an image or post link to get the prompt, settings, model and LoRAs that Civitai shows for it. Prompts a creator hid stay hidden. Mature images may need your Civitai API key (Settings) |
| ChatGPT, Gemini, Firefly, the Krea and FLUX websites, and others | A **"Confirmed AI-generated"** label with the service and date. These services do not store the prompt in the file, so there is none to show |

PNG, JPEG and WebP files work, whether you drop them, paste them with `Ctrl+V`, paste an image link, or right-click them in Windows Explorer and choose **Extract with PromptHound** (turn it on in Settings > Windows Integration). On Linux, the .deb adds PromptHound to the file manager's **Open With** menu for images.

## Privacy

- Your images and library stay on your PC (`%APPDATA%\PromptHound` on Windows, `~/.config/PromptHound` on Linux). There is no account, no analytics and no telemetry.
- The app goes online only to: look up models on **Civitai** (hashes, ids and names, never your images), show their preview pictures, fetch the links you paste, and check **GitHub** for updates.
- A **Civitai API key is optional**. If you add one it is encrypted on your PC (by Windows, or by the system keyring on Linux) and is only ever sent to Civitai.

## Questions

<details>
<summary><b>It says "Could not extract metadata"</b></summary>

The file has no generation data. Discord, Reddit, X, screenshots and many converters remove it. Try the original file from your generator, or from the Civitai page (pasting the image link works too).
</details>

<details>
<summary><b>Why is there no prompt for my ChatGPT or Gemini image?</b></summary>

They label their images as AI-generated (and PromptHound shows that label), but they do not save the prompt in the file. Keep the prompt yourself with <b>New Prompt</b>, which also takes up to five images.
</details>

<details>
<summary><b>What does the "name match" tag on a LoRA mean?</b></summary>

The file had no hash or id, so PromptHound guessed from the name. Hash and id matches are exact; a name match deserves a quick check, and you can re-link the LoRA by hand.
</details>

<details>
<summary><b>How do I back up or move my library?</b></summary>

Settings > Prompt Library Backup exports every prompt, folder, favorite and image to one `.zip`, and imports it on another PC.
</details>

## For developers

Build, test and release instructions are in **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**. The release history is in **[CHANGELOG.md](CHANGELOG.md)**, and bug reports and ideas are welcome as [issues](https://github.com/Kisaragi000/PromptHound/issues/new/choose). Everyone taking part is asked to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE). Made for the AI art community. PromptHound is provided as is, without warranty.
The open-source libraries it ships with are listed, with their licenses, in
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) and in the app under About.

You are responsible for the images you save and for following the rules of the sites you use.

PromptHound is an independent project. It is not affiliated with, endorsed by or sponsored by
Civitai, SeaArt, ComfyUI, Automatic1111, OpenAI, Google, Adobe or any other service it reads data
from. Their names and trademarks belong to their owners and are used only to say which formats
the app understands.
