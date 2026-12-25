# Where a file goes, and what moves it

> **Generated — do not edit.** Made by `npx tsx scripts/map-the-board.ts`, which reads the board's own code: the list of
> names a request is checked against, the table tying each name to the file answering it, and those
> files' own comments and refusals.
>
> [RULES.md](../RULES.md) says what the app does. This says how it is asked, and by what.

## From plugging a camera in

Each arrow is a thing somebody does. Nothing else moves a file.

```mermaid
flowchart TB
  camera(["a camera, plugged in"]) -->|copied off by itself| originals["the originals<br/>one folder per day"]
  originals -->|Scan| jumps["jumps<br/>files shot close together"]
  jumps -->|dragged onto a dropzone| dz[a dropzone]
  jumps -->|dragged onto a passenger| pax[a passenger]
  dz -->|Process| copies["the copies<br/>renamed, cropped, turned"]
  pax -->|Process| paxcopies["the copies<br/>in their own folder"]
  paxcopies -->|Montage, then the editor| film[the film]
  copies -->|Upload| storage[(the storage)]
  film -->|Upload| storage
  storage -->|Email| told(["the passenger has their link"])
  storage -->|Free| room(["room back on this machine"])
```

A file is only ever in one of those places, and only ever moves for one of those reasons — which is
why the board can say where everything is without remembering anything.

## The journeys, one at a time

### A day at a dropzone

Nobody in particular owns these jumps, so the files go into the dropzone’s folder as they are — no folder per jump, videos and photos together.

```mermaid
flowchart LR
  jumps["the day's jumps"] -->|save-groups| dz[filed at the dropzone]
  dz -->|process| copies["copies, named for the place and the time"]
  copies -->|upload-group| storage[("the dropzone's folder")]
  storage -->|free-dropzone| room([room back])
```

### A montage

One name is one folder, and the edit is the one thing that cannot be made again — which is why it is kept aside in every version, and why a new name renames the montage whole.

```mermaid
flowchart LR
  jump[a jump] -->|save-groups| pax[filed under a passenger]
  pax -->|process| copies[copies in their folder]
  copies -->|the film editor| edit[an edit]
  edit -->|render| film["the film, rendered"]
  film -->|upload-montage| storage[("their folder, and the backup")]
  storage -->|mark-emailed| told(["told, with their link"])
  storage -->|free-montage| room([room back])
```

### Taking something back

Everything goes back one step at a time, and only a loose file in Fresh files — with nowhere further back to go — is ever offered the bin.

```mermaid
flowchart LR
  pax[a montage] -->|reset-montage| before[back to before processing]
  pax -->|delete-montage| loose[loose in Fresh files]
  jump[a jump] -->|delete-jump| loose
  filed[a filed file] -->|move-files| loose
  loose -->|trash-unsorted| bin[("the bin, never emptied")]
```

## Every way in, in detail

The arrows above are the ones worth remembering. These are all of them — **40**,
of which **28** write the board's own record — grouped by the rule each one serves, in its own
words. Worth reading when you are in one of them, not before.

### Cropping and turning

The rule itself is in [RULES.md](../RULES.md), under _Cropping and turning_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `play-file` | A clip handed to the machine's own video player, which plays it at its full size with the graphics card decoding — where the browser, full screen, can only play what it has a decoder for (RULES, Cropping and turning). | works outside the record |

<details><summary><code>play-file</code> refuses</summary>

- _whatever went wrong underneath, in its own words_
- _a message naming the file or the jump_
- That file is no longer on the board.
- Open one clip at a time.

</details>

### Freeing space

The rule itself is in [RULES.md](../RULES.md), under _Freeing space_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `free-montage` | Delete a montage from this machine, once the storage is proved to hold all of it (RULES, Freeing space). | writes the record, needs the storage, writes the storage’s list, works outside the record |
| `free-dropzone` | Delete what of a dropzone is on the storage from this machine, once the storage is proved to hold it (RULES, Freeing space). | writes the record, needs the storage, works outside the record |
| `copy-back` | Files this machine gave back, asked for again from the card they are still on. | works outside the record |
| `bring-back` | One file fetched back off the storage, for footage this machine no longer holds: freeing deleted the original once the storage was proved to have it, and this is the way back (RULES, Freeing space). | writes the record, needs the storage, says how far it has got, works outside the record |

<details><summary><code>free-montage</code> refuses</summary>

- Connect the storage first — freeing needs it to prove it holds the files.
- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.

</details>

<details><summary><code>free-dropzone</code> refuses</summary>

- Connect the storage first — freeing needs it to prove it holds the files.
- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.

</details>

<details><summary><code>copy-back</code> refuses</summary>

- Nothing was asked for.

</details>

<details><summary><code>bring-back</code> refuses</summary>

- Connect the storage first.
- That file is no longer on the board.
- Nothing was asked for.

</details>

### Jumps

The rule itself is in [RULES.md](../RULES.md), under _Jumps_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `move-files` | Files go from wherever they are into a jump, a new jump or a place — the one move a drag on the board and a drop from the computer both make (RULES, Jumps). | writes the record, works outside the record |
| `delete-jump` | A jump is deleted and its files go back to Unsorted, loose (RULES, Jumps). | writes the record, works outside the record |

<details><summary><code>move-files</code> refuses</summary>

- Select at least one file to move.
- On the NAS — cropping, re-timing and moving are closed. Take it off the NAS to change it.
- This montage was freed from this machine — nothing of it is here to change.

</details>

<details><summary><code>delete-jump</code> refuses</summary>

- It is on the storage — uploaded is the end of editing.
- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.
- This montage was freed from this machine — nothing of it is here to change.
- That jump is no longer on the board.

</details>

### Making a montage

The rule itself is in [RULES.md](../RULES.md), under _Making a montage_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `make-montage` | Picked files, or a whole jump, made a montage under one name (RULES, Making a montage). | writes the record, works outside the record |

<details><summary><code>make-montage</code> refuses</summary>

- Pick the files the montage is made of.
- Give the montage a name.
- Freed from this machine — on the storage only, with no file here to copy.
- Those files are no longer on the board.

</details>

### Network storage

The rule itself is in [RULES.md](../RULES.md), under _Network storage_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `upload-group` | A jump, several, or a whole place goes up to its folder on the storage, each file checked against what is already there before a byte moves (RULES, Network storage). | writes the record, needs the storage, says how far it has got, works outside the record |

<details><summary><code>upload-group</code> refuses</summary>

- Nothing was asked for.
- Upload a montage from its own card: its film and photos go to its folder and its original videos to the backup, which an upload of the whole folder cannot do.
- It is being processed — upload it once that is done.
- A film there is being rendered — upload it once the render is done.
- _a message naming the file or the jump_
- Connect the storage first.

</details>

### Places

The rule itself is in [RULES.md](../RULES.md), under _Places_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `remove-destination` | A place taken off the board: what was filed there is back in Fresh files, keeping its jumps and everything decided about them (RULES, Places). | writes the record, works outside the record |

<details><summary><code>remove-destination</code> refuses</summary>

- That destination is no longer on the board.
- Something there is on the storage — uploaded is the end of editing.
- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.

</details>

### Principles

The rule itself is in [RULES.md](../RULES.md), under _Principles_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `montage-link` | A montage's folder on the storage, handed out by a link — made, or taken away — and the storage's list told which, so that any machine of the club sees it. | writes the record, needs the storage, writes the storage’s list, works outside the record |
| `destination-link` | A destination's folder on the storage handed out by a link — made, or taken away — by hand: uploading into a destination gives it none. | writes the record, needs the storage, works outside the record |

<details><summary><code>montage-link</code> refuses</summary>

- Say which folder the link is for.
- That folder is not one SkyDock delivers into.
- This montage is not on the storage’s list — upload it first.
- Connect the storage first — the list of montages is kept there.

</details>

<details><summary><code>destination-link</code> refuses</summary>

- Say which folder the link is for.
- That destination is no longer on the board.
- That folder is not one SkyDock delivers into.
- Connect the storage first.

</details>

### Putting files in the bin

The rule itself is in [RULES.md](../RULES.md), under _Putting files in the bin_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `trash-unsorted` | Files nobody wants go to the bin, from Fresh files or out of a montage (RULES, Putting files in the bin). | writes the record, works outside the record |
| `from-bin` | Files taken back out of the bin (RULES, Putting files in the bin): moved into the originals under the day each was shot, and scanned, which puts them in Fresh files as a scan puts any new file. | works outside the record |

<details><summary><code>trash-unsorted</code> refuses</summary>

- Select at least one file to put in the bin.
- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.
- This montage was freed from this machine — nothing of it is here to change.

</details>

<details><summary><code>from-bin</code> refuses</summary>

- Pick the files to bring back.

</details>

### Sending picked files

The rule itself is in [RULES.md](../RULES.md), under _Sending picked files_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `send-files` | Picked files go up as the plan says, the way a montage does, and leave nothing on the board but the transfers panel's line (RULES, Sending picked files). | needs the storage, says how far it has got, works outside the record |

<details><summary><code>send-files</code> refuses</summary>

- Pick the files to send first.
- Those files are no longer on the board.
- Connect the storage first.

</details>

### Taking a montage back

The rule itself is in [RULES.md](../RULES.md), under _Taking a montage back_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `reset-montage` | Back to just named, keeping every decision — or undone altogether (RULES, Taking a montage back). | writes the record, works outside the record |
| `delete-montage` | Back to just named, keeping every decision — or undone altogether (RULES, Taking a montage back). | writes the record, works outside the record |
| `start-edit-again` | Back to just named, keeping every decision — or undone altogether (RULES, Taking a montage back). | writes the record, works outside the record |

<details><summary><code>reset-montage</code> refuses</summary>

- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.

</details>

<details><summary><code>delete-montage</code> refuses</summary>

- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.

</details>

<details><summary><code>start-edit-again</code> refuses</summary>

- It is being processed — wait for it to finish.
- It is being uploaded — wait for the upload to finish.
- Its film is being rendered — wait for the render to finish, or cancel it.

</details>

### The board

The rule itself is in [RULES.md](../RULES.md), under _The board_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `save-groups` | What the board decided about its jumps, its places and the crop of each file, saved — bar what a frozen montage forbids — and answered with what was saved, so the board redraws from the server rather than trusting its own optimistic copy (RULES, The board). | writes the record, works outside the record |
| `look-at-board` | The board looks at its record again, because the record changed under nobody's hand here — another tab, a script, a hand edit (RULES, The board). | answers, and changes nothing |

<details><summary><code>save-groups</code> refuses</summary>

- _whatever went wrong underneath, in its own words_
- On the NAS — cropping, re-timing and moving are closed. Take it off the NAS to change it.
- This montage was freed from this machine — nothing of it is here to change.

</details>

### The workflow

The rule itself is in [RULES.md](../RULES.md), under _The workflow_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `camera-copied` | A camera plugged in has been copied off and scanned on the machine: the board looks again, and hears what came off (RULES, The workflow). | answers, and changes nothing |

### Times and dates

The rule itself is in [RULES.md](../RULES.md), under _Times and dates_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `shift-group-time` | A jump's files move in time together, so that its earliest file lands on the anchor (RULES, Times and dates). | writes the record, works outside the record |
| `retime-file` | One file's time corrected on its own (RULES, Times and dates). | writes the record, works outside the record |
| `gather-files-time` | Picked files all put on the anchor's day, the one with the lowest time of day at the anchor's time and each of the others as far after it as it was in its own day (RULES, Times and dates). | writes the record, works outside the record |

<details><summary><code>shift-group-time</code> refuses</summary>

- That is not a time.
- This montage was freed from this machine — nothing of it is here to change.
- That jump is no longer on the board.

</details>

<details><summary><code>retime-file</code> refuses</summary>

- That is not a time.
- It is on the storage — uploaded is the end of editing.
- This montage was freed from this machine — nothing of it is here to change.
- That file is no longer on the board.
- Correct one file at a time.

</details>

<details><summary><code>gather-files-time</code> refuses</summary>

- Pick the files to move in time.
- That is not a time.
- It is on the storage — uploaded is the end of editing.
- Those files are no longer on the board.
- This montage was freed from this machine — nothing of it is here to change.

</details>

### Uploading a montage

The rule itself is in [RULES.md](../RULES.md), under _Uploading a montage_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `upload-montage` | A montage goes up as its plan says — each item built once and sent to every destination it was put in — and the storage's own list of montages follows (RULES, Uploading a montage). | writes the record, needs the storage, writes the storage’s list, says how far it has got, works outside the record |

<details><summary><code>upload-montage</code> refuses</summary>

- It is being processed — upload it once that is done.
- Its film is being rendered — upload it once the render is done, or cancel the render to send the film as it was.
- Connect the storage first.
- That montage is no longer on the board.

</details>

### Where the jump is in a clip

The rule itself is in [RULES.md](../RULES.md), under _Where the jump is in a clip_.

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `set-moment` | One of a jump's moments, moved by hand. | writes the record, works outside the record |

<details><summary><code>set-moment</code> refuses</summary>

- Say which moment it is.
- A jump goes door, opening, canopy, ground — the marks have to say the same.
- That file is no longer on the board.
- Move one mark at a time.

</details>

### No rule named

| asked for | what it does | what it reaches |
| --- | --- | --- |
| `merge-groups` | Two jumps become one, and the one may be re-timed in the same move so that it starts, by its own run, at the anchor. | writes the record, works outside the record |
| `process` |  | answers, and changes nothing |
| `cancel-process` |  | answers, and changes nothing |
| `cancel-upload` | Stops what is being uploaded, at any moment, and answers once it has stopped: nothing of it is recorded, and what was already sent is found again by the next upload. | answers, and changes nothing |
| `cancel-render` |  | works outside the record |
| `reset-moments` | The marks put back where the camera measured them, whatever was moved by hand since. | writes the record, works outside the record |
| `redo-moments` | For development only: a clip forgets where its jump is, marks moved by hand and all, and the pass that finds it runs again at once, with its progress shown as ever — for trying the finding out on real footage. | writes the record, works outside the record |
| `copy-files` | the same files into another jump as well, staying where they are | writes the record, works outside the record |
| `regroup-loose` | the loose files of the sorting area are clustered into jumps again, by time | writes the record |
| `reset-fresh` | everything still in Fresh files, back as a scan would first have left it | writes the record, works outside the record |
| `imported` | files were just added — from the computer, one request each, or off a camera as each lands: the board looks again | answers, and changes nothing |
| `mark-emailed` | The passenger was emailed — or, taken back, was not. | writes the record, needs the storage, writes the storage’s list |
| `mark-done` | A montage is done when the person says so — whatever else it has been through, and without being uploaded — or no longer done, taken back: all the jumps of the same montage together, since they are one to whoever it is for. | writes the record |
| `open-folder` | The folder a montage's film and edit are in, shown in the machine's own file manager, so that they can be taken and used as they are. | works outside the record |

<details><summary><code>merge-groups</code> refuses</summary>

- This montage was freed from this machine — nothing of it is here to change.
- That jump is no longer on the board.

</details>

<details><summary><code>process</code> refuses</summary>

- It is being uploaded — process it again once the upload is done.
- Its film is being rendered from these copies — process it again once the render is done, or cancel it.

</details>

<details><summary><code>cancel-process</code> refuses</summary>

- Nothing is being processed.

</details>

<details><summary><code>cancel-upload</code> refuses</summary>

- Nothing is being uploaded.

</details>

<details><summary><code>cancel-render</code> refuses</summary>

- Nothing is being rendered.

</details>

<details><summary><code>reset-moments</code> refuses</summary>

- Its marks are where the camera put them.
- That file is no longer on the board.
- Put back one clip at a time.

</details>

<details><summary><code>redo-moments</code> refuses</summary>

- This is only for development.
- That file is no longer on the board.
- Redo one clip at a time.

</details>

<details><summary><code>copy-files</code> refuses</summary>

- Pick files and a jump to copy them into.
- That jump already holds those files.
- Freed from this machine — on the storage only, with no file here to copy.
- Those files are no longer on the board.
- This montage was freed from this machine — nothing of it is here to change.

</details>

<details><summary><code>regroup-loose</code> refuses</summary>

- Nothing to regroup — the sorting area has no loose files.

</details>

<details><summary><code>reset-fresh</code> refuses</summary>

- There is nothing in Fresh files to reset.

</details>

<details><summary><code>mark-emailed</code> refuses</summary>

- Say which montage was emailed.
- This montage is not on the board or on the storage’s list.

</details>

<details><summary><code>mark-done</code> refuses</summary>

- This montage was freed from this machine — nothing of it is here to change.
- That montage is no longer on the board.

</details>

<details><summary><code>open-folder</code> refuses</summary>

- This montage is on the storage only — there is no folder of it here any more.
- Its folder is not there yet — it is made with the first edit of the film.
- _whatever went wrong underneath, in its own words_
- That montage is no longer on the board.

</details>

## What refuses what

One rule enforced in one place is easy to see. These are enforced in several, which is the part that
is hard to hold in your head: the same sentence, said by everything that has to say it.

**This montage was freed from this machine — nothing of it is here to change.**
`save-groups` · `merge-groups` · `shift-group-time` · `retime-file` · `gather-files-time` · `move-files` · `copy-files` · `delete-jump` · `trash-unsorted` · `mark-done`

**It is being processed — wait for it to finish.**
`delete-jump` · `remove-destination` · `trash-unsorted` · `reset-montage` · `delete-montage` · `start-edit-again` · `free-montage` · `free-dropzone`

**It is being uploaded — wait for the upload to finish.**
`delete-jump` · `remove-destination` · `trash-unsorted` · `reset-montage` · `delete-montage` · `start-edit-again` · `free-montage` · `free-dropzone`

**Its film is being rendered — wait for the render to finish, or cancel it.**
`delete-jump` · `remove-destination` · `trash-unsorted` · `reset-montage` · `delete-montage` · `start-edit-again` · `free-montage` · `free-dropzone`

**That file is no longer on the board.**
`retime-file` · `set-moment` · `reset-moments` · `redo-moments` · `play-file` · `bring-back`

**Connect the storage first.**
`upload-group` · `upload-montage` · `send-files` · `destination-link` · `bring-back`

**Those files are no longer on the board.**
`send-files` · `gather-files-time` · `copy-files` · `make-montage`

**That jump is no longer on the board.**
`merge-groups` · `shift-group-time` · `delete-jump`

**Nothing was asked for.**
`upload-group` · `copy-back` · `bring-back`

**That montage is no longer on the board.**
`upload-montage` · `mark-done` · `open-folder`

**That is not a time.**
`shift-group-time` · `retime-file` · `gather-files-time`

**It is on the storage — uploaded is the end of editing.**
`retime-file` · `gather-files-time` · `delete-jump`

**On the NAS — cropping, re-timing and moving are closed. Take it off the NAS to change it.**
`save-groups` · `move-files`

**It is being processed — upload it once that is done.**
`upload-group` · `upload-montage`

**Freed from this machine — on the storage only, with no file here to copy.**
`copy-files` · `make-montage`

**That destination is no longer on the board.**
`remove-destination` · `destination-link`

**Connect the storage first — freeing needs it to prove it holds the files.**
`free-montage` · `free-dropzone`

**Say which folder the link is for.**
`montage-link` · `destination-link`

**That folder is not one SkyDock delivers into.**
`montage-link` · `destination-link`

## The other ways in

These are the board's own, not everything that writes. `api/nas` has a list of its own,
`api/share-link` another, and `api/scan` and `api/import` write with no intent
at all — the Scan button is one of those. They are named here so this does not pretend to be
everything.
