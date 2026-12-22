# Changelog

## Unreleased

### Added
- **More generators.** PromptHound now reads images from Draw Things, Easy Diffusion, Midjourney
  (when the download includes the prompt), NovelAI WebP files, old InvokeAI versions, and JPEG and
  WebP files saved by ComfyUI's Save Image Extended add-on.
- **Newer ComfyUI workflows.** The prompt is found in workflows with switches and "enhance my
  prompt" steps (Krea 2, Flux 3, Qwen Image 2.1 and others), in subgraphs, and in images made by
  online models such as Gemini. If a language model rewrote the prompt, you get the text you wrote,
  because the rewritten one is not saved in the image.
- **Civitai links use Civitai's official lookup.** Pasting an image or post link gives the prompt,
  settings, model and LoRAs that Civitai has for it, instead of reading them off the web page. For a post with
  several images, the first one with a prompt is used. If the creator hid the prompt, PromptHound says so
  and does not try to get around it. Mature images may need your Civitai API key in Settings.
- The "Confirmed AI-generated" label names Krea and FLUX (Black Forest Labs) as the service.

### Fixed
- ComfyUI: a LoRA or step count that a switch turned off is no longer shown as used.
- Fooocus images are no longer labeled NovelAI, and now show their model, CFG and LoRAs.
- InvokeAI images show the model name and LoRAs.
- NovelAI V4 and newer: the separate prompts for each character are included.
- An unreadable ComfyUI workflow is no longer shown as the prompt.

## v1.2.1

### Changed
- **The library stays where you left it.** After opening an entry and going back, the Prompt
  Library is at the same scroll position, with the same folder, search, filters, Grid/Table view
  and selected entry (until the app is closed).

## v1.2.0

### Added
- **PromptHound runs on Linux.** Every release now also has two Linux downloads: an AppImage
  (one file for almost any Linux, updates itself like the Windows installer) and a .deb for
  Ubuntu, Linux Mint and Debian (normal install with a menu entry, and PromptHound in the file
  manager's "Open With" menu for images). The .deb shows a notice with a link to the Releases
  page when a new version is out.

### Changed
- On Linux, the Windows-only Explorer menu option is hidden in Settings and in the setup wizard
  (which has 3 steps there instead of 4). About now says Windows and Linux.

## v1.1.11

### Added
- **Legal section in About.** It says PromptHound is free MIT software provided as is, that it is
  not affiliated with Civitai, SeaArt, ComfyUI, Automatic1111 or other services it names, and that
  users are responsible for the images they save and for following each site's rules. An
  "Open-source licenses" list shows the license of every library that ships inside the app
  (THIRD-PARTY-NOTICES.txt, checked in CI).

## v1.1.10

### Changed
- **Deleting asks first.** In Edit Library, Delete Image and Delete Selected open a small window
  asking to confirm. Enter (or the Delete button) deletes; Esc or Cancel keeps the entries.

### Fixed
- Library cards no longer bob up and down while scrolling fast. The card under the mouse kept
  playing its hover lift as cards passed under it; the lift now pauses while scrolling. Cards
  that come into view also take the exact height of the cards on screen (even after resizing the
  window or switching Edit Library), so rows don't shift as they appear.

## v1.1.9

### Added
- **Name and Folder on the result page.** Under Quick Actions there is a Name field and a Folder
  menu (with "New folder…"). Saving puts the entry in that folder; the menu starts on the folder
  you last saved into. On a saved entry, Rename changes its name and the Folder menu moves it.
- **Change a LoRA's weight on an entry.** Click the weight on a LoRA card to type a new one.
  Weights changed there or in the LoRA Weight & Trigger Mixer are saved to the library entry.
- **Names fill in from a pasted link.** Pasting a Civitai or SeaArt model link into an empty LoRA
  or base model row fills in the model's name straight away ("Looking up…" while it waits).

### Changed
- An entry saved without a name is named after its base model (or the image's file name),
  instead of the first prompt tag. This also applies to batch saves.
- The LoRA Weight & Trigger Mixer folds and unfolds with a click on its title, starts folded and
  remembers your choice. Its sliders go up to 5 and snap to 0.8, 1, 1.5, 1.8, 2, 3, 4 and 5 while
  dragging, with marks at those weights.
- Batch saves ("Save as one entry", "Save each separately") go to the chosen folder too.

## v1.1.8

### Added
- **Add or change LoRAs on saved entries.** On a library entry's page, the LoRAs section under the
  Base Model has "+ Add LoRA" (or Edit when it already has some): the same rows as the New Prompt
  form, with name, weight and a model page link for each.
- The Base Model's Edit button also takes a model page link now.
- **Readable prompt layout.** The prompt format menu has a Readable tab that regroups the tags,
  with a blank line between groups: style, artist and trigger words; character; pose and
  expression; background; quality tags. Unknown single words (like LoRA trigger words) go to the
  top group; other unknown names stay with the tag before them.
- **Reorder folders.** In Edit Library, drag a folder up or down the folder list.

### Changed
- Number fields (Steps, LoRA weight) no longer show the browser's spin arrows.
- The new-folder field in the New Prompt form has an X instead of a Cancel button that
  overflowed its border.

## v1.1.7

### Fixed
- **Library images are always kept in the app's own folder.** An image opened with Select file
  (or Explorer's menu), from a web link, or pasted, was saved only as a pointer to the original
  file or web address, so moving or deleting the original broke the entry. New entries now get a
  copy, and existing entries are copied once when the app starts (while the original still exists).
- Sync Models now counts only models that are actually new, says "Catalog up to date" when there
  are none, and fetches the newest LoRAs instead of the most downloaded ones the app already has.
- Scrolling fast through a big Prompt Library no longer stutters: cards out of view are skipped
  until they scroll in.

## v1.1.6

### Added
- **Japanese interface (日本語)**: choose it in Settings > Language.
- **LoRAs in New Prompt**: add LoRAs with their weights when filling in a prompt by hand. They
  are looked up on Civitai like extracted ones, and so is the base model you type.
- **Fill in manually**: when an image has no generation data, one click opens the New Prompt
  form with that image already attached.
- **Model links**: the link button next to a LoRA or the model in New Prompt takes a model page
  link (Civitai, SeaArt, Hugging Face or any site). A Civitai link fills in the exact model, a
  SeaArt link its name and cover from the page; the entry's model card opens the link.

### Changed
- Japanese texts reviewed by a proofreader.

### Fixed
- Opening a library entry right after a failed extraction no longer shows the old error screen.

## v1.1.5

### Added
- **Rename a library entry**: in Edit Library each card has a Rename button, or double-click
  an entry's name in the side panel.
- **Change the base model by hand**: open a library entry and press Edit on its Base Model card.
- **Save several images as one entry**: after dropping several images, "Save as one entry"
  keeps them together in one library entry (up to 5 images). "Save each separately" still
  saves one entry per image.
- **See every image of an entry**: opening a library entry with several images shows them as
  thumbnails under the main image; click one to view it.

### Changed
- **Empty folders show a searching hound**: the note for an empty folder (or a search with no
  matches) is centered, with a picture above it.
- **No quick delete icon on library cards**: the trash icon deleted without asking. Delete
  entries from Edit Library instead.

### Fixed
- **Long folder names** wrap onto a new line and stay left-aligned like the others.
- **Rename and Delete on one line** on Edit Library cards, the same height on every card.
- **Home buttons line up**: the three Home card buttons now sit on one line at any window
  size, even when a card's text wraps onto more lines.

## v1.1.4

### Changed
- **New Prompt on the Home screen**: the third Home card now opens the New Prompt form, so a
  prompt can be added by hand in one click. The Library is still one click away in the sidebar.
- **Shorter Home card texts** in every language, so the cards read at a glance.
- **One delete button per card**: in Edit Library, the small red trash icon in the corner of
  each card is gone. Each card keeps its "Delete Image" button.

## v1.1.3

### Fixed
- **Moving items to a folder**: in Edit Library, the faint folder list and the separate Move
  button are now one clear "Move to folder" button. Pick a folder from it and the selected
  items move right away; "New folder…" asks for a name first. The button stays greyed out
  until something is selected.
- **Calmer selection colour**: selected images in Edit Library are marked in orange instead of
  red, since selecting is not deleting. Delete buttons stay red.

## v1.1.2

### New
- **Chinese language**: Settings > Language now also offers 简体中文 (Simplified Chinese).
  LoRA, CFG Scale, Checkpoint and tool names stay in English, as Chinese AI-art users write
  them. Chinese characters, in the interface or in prompts, use the Windows Chinese font.

### Fixed
- **Phrase search with any quotes**: library search treats “curly” and «angle» quotes like
  plain ones, so searching for an exact phrase works from Chinese and Russian keyboards.

## v1.1.1

### New
- **Russian language**: Settings has a new Language choice (English or Русский) that changes
  every menu, label and message at once. The choice is remembered. Prompts, model names and
  your own folder names are never translated.

### Fixed
- **Text staying inside its boxes**: Settings descriptions wrap beside their buttons instead
  of running under them, the result page keeps its title readable in narrower windows, and
  image tiles, folder buttons and input hints no longer cut off long labels.

## v1.1.0

PromptHound is now open source, and versions move to 1.1 from here.

### New
- **Updates in the sidebar**: under About, the sidebar shows the installed version, whether
  it is up to date, and a "Check for updates" button (or "Restart to update" once a new
  version has downloaded). The portable version gets a link to the Releases page instead.

### Changed
- **Setup banner**: once setup is done (in the wizard or by saving Settings), the Home
  banner shrinks to a quiet "Setup complete" line with a "Run again" button.
- **Faster library**: folder counts, filters and search results are only recalculated when
  the library or a filter changes, and thumbnails load as they scroll into view.

### Fixed
- **About** showed version 0.1.0 in the installed app; it now shows the real version.
- Links opened from the app only go to web pages (http/https), never to local files or
  other programs.

## v1.0.18

### New
- **Update notice on Home**: when a new version is found, the banner at the top of Home
  shows it downloading, then offers "Restart to update".

### Fixed
- **Window size**: the window now fits the screen it opens on. On smaller or scaled
  screens it opens maximized, and the title bar button switches between Maximize and
  Restore down (before, it opened stretched over the screen without being maximized, so
  the button could not shrink it).
- **About > Updates** shows the installed version and a "Check for updates" button with
  the result in plain words (up to date, downloading, ready to restart, or why the check
  failed). Before, a failed update check showed nothing at all, and About listed an old
  placeholder version.

## v1.0.17

### New
- **Explorer right-click menu**: "Extract with PromptHound" on PNG, JPEG, WebP and AVIF
  files (Settings > Windows Integration, or the setup wizard). Images opened from it go
  to the running window; selecting several opens them as one batch.
- **Library backup**: Settings > Prompt Library Backup exports every prompt, folder,
  favorite and image to one .zip, and imports one on this or another PC. Prompts already
  in the library are kept as they are.
- **Paste keeps the prompt**: pasting an image copied in a browser fetches the original
  file (Civitai's resized copies are swapped for the original upload). Pasting an image
  link or an Explorer "Copy as path" path opens it too.
- **Library search** matches every word across title, prompts, model, LoRAs and trigger
  words, sampler and folder; `"phrases"` and `-word` work. New model and LoRA filters.
- **SeaArt links**: every LoRA card and the LoRA details dialog link to a SeaArt search.

### Fixed
- **PNG prompts are found in more images**: UTF-8 text in PNG text chunks no longer shows
  as garbled characters (Japanese, emoji, curly quotes); parameters stored in an XMP
  packet or a PNG EXIF chunk are read instead of showing the raw XML or nothing; ComfyUI
  graphs written with `NaN` values are traced again; and parameters hidden in the pixels
  (NovelAI, A1111 stealth-pnginfo) are read when the text chunks were stripped.
- JPEG XMP metadata no longer comes back as raw XML in the prompt.
- Favorites: a single favorite keeps the normal card size instead of filling the row.
- Sampler names keep their scheduler ("DPM++ 2M Karras" showed as "DPM++ 2M"), including
  A1111 1.9+'s separate "Schedule type".
- NovelAI samplers show as labels ("Euler a" instead of "k_euler_ancestral").
- Web links opened from the app go to the default browser instead of an app window.
- The desktop app no longer stores the Civitai API key in plain text next to the
  encrypted copy; an existing plain copy is moved and deleted.

### Removed
- Settings toggles that had no effect (Clipboard Auto-Detection, Resolve Remote LoRAs,
  Default Archive Directory) and the setup wizard's drag and hotkey options.

### Project
- Tests (`npm test`) and a CI workflow (typecheck, tests, build) on every push and pull
  request; the typecheck now covers the Electron main process.
- Removed unused dependencies and leftover AI Studio files; archived old planning docs;
  added the MIT LICENSE file the README refers to.

## v1.0.16

### Several images per prompt
- New Prompt has an image area: drop, paste or browse up to 5 images, remove them or
  pick the cover (the first image).
- If an added image has generation data, the empty fields (title, prompt, negative
  prompt, model, sampler, steps) are filled from it; what you typed is never replaced.
  CFG, seed, size and LoRAs from the image are kept too.
- Library cards and the detail pane show ‹ › arrows (on hover) and dots for items with
  more than one image; the arrows never select or open the card. ← → switch images in
  the detail pane, and clicking the image opens a full-size view.
- "Edit images" / "Add images" in the detail pane adds, removes or reorders the images
  of any saved prompt, including ones saved from an extraction.
- Table view shows the cover with a "+N" badge.

### Storage
- The desktop app keeps library images as files in its data folder
  (`library-images\<item>\`, original plus a small thumbnail) instead of inside the
  library data; deleting a prompt deletes its images. Images of dropped files saved from
  the result page are stored the same way.

### Other
- Themed dropdowns replace the Windows lists for the New Prompt folder, Edit Library's
  "Move to folder…" and the Civitai platform setting (keyboard: arrows, Enter, Esc).
- Prompts without a sampler, steps, CFG or seed show "—" instead of made-up defaults
  ("Euler a", 30, 7); New Prompt no longer pre-fills "SDXL Base 1.0 / Euler a / 30".
- Dropping or pasting images while a dialog is open no longer starts an extraction.

## v1.0.15

### AI labels (ChatGPT, Gemini and others)
- Images from ChatGPT / OpenAI, Google Gemini, Adobe Firefly, Microsoft, Meta and other
  services contain no prompt, but many carry a provenance label: C2PA Content
  Credentials (PNG, JPEG, WebP) or an IPTC "AI-generated" source type in XMP.
- When an image has no generation metadata but has such a label, the result page shows
  "Confirmed AI-generated image" (or "AI-edited" for partly generated images), the
  service, model, creation date, the app that wrote the label and the signer, and
  explains that no prompt is available.
- Images whose Content Credentials do not mark them as AI (e.g. camera photos) say so.
- The label is read offline and shown as written; its signature is not verified.
  Screenshots and most social media uploads remove it.

## v1.0.14

### Prompt Library
- Edit Library: click a folder to show Rename and Delete folder. Rename moves the
  folder's prompts along; a name already in use is refused.
- Delete folder asks for confirmation (with Cancel) and never deletes prompts: the
  folder's prompts stay in All Prompts.
- Removed the "Edit Mode Active" label from the edit toolbar.

### Fixed
- Installer: the "Launch PromptHound" checkbox text on the last page was drawn black
  on the dark background and was unreadable.

## v1.0.13

### Save to Library
- After saving, the button turns green with a check ("Saved · View in Library") and
  stays that way for this image; clicking it again opens the item in the Prompt
  Library instead of saving a duplicate.
- Saved items are titled from the first descriptive prompt tag, skipping quality and
  rating tags such as "score_9", "masterpiece" or "very awa".

### Fixed
- Prompt Library previews shrank to a thin strip once the grid had more rows than fit
  the window; every card keeps the same 4:3 frame.
- Recent Recipes: long model names pushed the LoRA badge out of its card; names are
  now shortened with "…" and the badge stays on one line.
- Settings: the "Key saved (encrypted)" badge and the Civitai platform list no longer
  overflow their boxes.
- Button icons sat above their labels instead of beside them.

## v1.0.12

### Updates and installer
- Automatic updates: the installed app checks GitHub for a new version at start (and
  every few hours), downloads it in the background and shows "Restart to update".
  The update also installs by itself the next time the app is closed. Works from
  1.0.12 on; install 1.0.12 once by hand. The portable build does not update itself.
- Redesigned installer: new artwork, dark theme, welcome and finish pages. Running a
  newer installer replaces the installed version in place; library and settings are kept.
- Windows may still show a SmartScreen warning because the installer is not code-signed.

### Fixed
- Dropping a working image after one that failed kept showing the error; the new image
  now opens, and the failed one stays in the image strip.
- The saved image card showed black boxes instead of dropped images (and sometimes
  model previews); all images are now embedded before the card is drawn.
- Library items saved from dropped or pasted images lost their preview after a
  restart; a small copy of the image is now stored with the item.
- Favorites left an empty column on the right on wide windows.

### Previews
- The Prompt Library (grid, detail pane, table), Favorites and recent extractions use
  one 4:3 frame and show the whole image instead of cropping it.

## v1.0.11

### Image card ("Save Image Card")
- Shows the base model and every LoRA with its preview image, name, version, base
  model and weight, instead of plain text pills.
- The layout follows the image: model and LoRAs sit under wide images and next to
  tall ones; the four main settings share one row.
- LoRA re-links made on the result page are reflected on the card.
- Exports still work offline: previews that cannot be loaded show an icon.

## v1.0.10

### Prompt Library and Favorites
- Edit Library: select items and move them to an existing folder or a new one
  (Move to folder… → + New folder…).
- Favorites work like the Prompt Library: the first click previews a favorite in a
  side pane (image, prompt, settings, LoRAs), a second click or a double-click opens
  the full result.

### Fixed
- Esc closes the full-size image view, as its close button says.
- The saved image card ("Save Image Card") and the LoRA trigger-word chips still used
  the old green theme; both now use the current blue-black palette.
- The image card shows the generator name (e.g. "A1111 / Forge", "ComfyUI") instead of
  "UNKNOWN", and hides the badge when the generator is unknown.
- The About page names the current theme.

## v1.0.9

### Fixed
- Dropping an image after opening a Prompt Library, Favorites or Recent item showed
  that saved item instead of the new extraction; it only corrected itself after a
  second image. Every new extraction now leaves the saved-item view.
- LoRA re-link / unlink edits no longer carry over to the next image, and they are
  kept when saving to the library.
- "Open Image" on the result page in the desktop app now extracts the chosen file.

### Base model card
- The checkpoint is identified the same way as LoRAs (file hash, Civitai version id,
  AIR id, then name) and shown in a card with a preview image, version, base model and
  how it was matched.
- The offline catalog now also covers the 1,000 most-downloaded checkpoints. On 308
  real Civitai images the base model was identified in 96% of cases online and 80%
  offline.
- Cover images are loaded as small thumbnails instead of full-size originals (about
  100 KB instead of several MB), with an icon when a preview cannot be loaded.

## v1.0.8

### Prompt extraction
- PromptHound's own PNG / WebP / JPEG readers now run alongside Civitai's metadata
  engine, and the results are merged field by field instead of keeping whichever
  parser answered first.
- ComfyUI: rewritten graph tracing. Prompts are found through text, primitive,
  concatenate and wildcard nodes and through ControlNet / guidance / area nodes; the
  sampler that produced the saved image is reported (base pass for hires fix);
  SamplerCustom(Advanced), Flux guidance, Efficient Loader, rgthree / CR / Efficiency /
  Easy-Use LoRA loaders, bypassed and muted nodes and workflow-only images are handled.
- EXIF text (JPEG / WebP) is decoded by its declared charset, including UTF-16 and
  Windows XPComment; SwarmUI images now extract, with their LoRA weights and hashes.
- Civitai on-site images: the checkpoint and every LoRA are read from
  "Civitai resources"; `<lora:>` tags and resource entries are no longer duplicated.
- `<lyco:>` tags, A1111 sampler labels for internal sampler ids, clean prompts without
  leftover commas.

### LoRA identification
- No more invented LoRAs from prompt words (e.g. "highly detailed" was reported as a
  Detail Tweaker LoRA).
- Exact identifiers first: file hash (SHA256 or AutoV3, as written by A1111), Civitai
  version id, and Civitai AIR ids (`urn:air:...:civitai:MODEL@VERSION`); name matching
  only as a fallback. Each LoRA card shows how it was matched.
- LyCORIS (LoCon) and DoRA models are included in searches.
- New offline catalog generated from Civitai: 2,000 models with full details plus a
  compact index covering every version of the top 10,000 models. The old catalog was
  largely incorrect (wrong ids, invented hashes and trigger words).
- Found and linked LoRAs are saved and reused across sessions, in both the window and
  the background extraction process; the Civitai API key now applies to both.
- Measured on 361 real Civitai images (678 LoRAs): 99.6% identified online, 80%
  offline; every hash-verified match correct.

### Prompt Library
- Four real example images with their actual settings replace the placeholder samples.

### Developer
- `npm run catalog:build` / `catalog:verify` to regenerate and check the offline catalog.
- `npm run benchmark:collect` / `benchmark:eval` to measure LoRA identification.
