# Working on files

## Cropping and turning

A file is opened by double-clicking it, from the inspector, or with Enter on the file being looked at,
playing its proxy when there is one. A clip the window cannot draw — 4K HEVC, as a DJI or a recent GoPro
shoots — says so in place of its picture until its proxy is made, and then plays the proxy without being
opened again. A window that cannot play H.264 — the format proxies are made in — can show no clip at
all, and says so. Space plays a clip and pauses it, whichever button was pressed last.

**Full screen.** The picture takes the whole screen on its own — the button, F, or a double-click on
it — with the window's own player under a clip so it can be watched rather than dragged, and the
photo at its own size. There a clip with a small copy opens on that copy, which plays at once
wherever the window can play H.264 and may be all a 4K original lets it show; _Proxy_ and _Original_,
at the corner of the screen, switch between it and the file itself at the quality it was shot in —
which is the one to judge a picture by — and it opens on the small copy again each time. Switching, or
leaving the screen, keeps the clip at the moment it was at, playing if it was playing. The same _Proxy_ and _Original_ are also at the bottom right of the picture in the preview window itself, for a clip that has a small copy, so the original can be looked at without full screen; the choice is kept until the full screen is entered or left, which open on the small copy. A clip
with no small copy is itself already and has no choice to make; a clip this window has no decoder
for stays on the small copy when asked for the original, and says so.

**In the machine's own player.** A clip can also be handed to whatever plays videos on this machine,
which opens it as it was shot whatever the window can decode — one button, the file itself, nothing
copied or converted first. A file this machine no longer holds is not offered: it is on the storage,
and plays from the storage's own list. Escape comes back to the dialog, at the same moment
of the clip. Nothing is decided there: the rectangle and the marks are for the dialog.

The picture fills the left of the dialog, taking all the height the timeline and the graph under it leave —
the taller the window, the bigger the picture, down to a least height when it is short; the right side says what is being decided, in one panel with a tab for each: _Cut_ (the jump's marks
and the trim, with what the file will weigh once trimmed), _Frame_, _Turn_ and _Info_ (what is known of
the file and what is already on it). A photo has only _Turn_ and _Info_.
The picture carries a corner tag saying where in the jump the playhead is and what frame it will come out
in, no button over its middle (the Space key plays and pauses it), and the time along its foot; under it, step back or forward ten
seconds, _Start here_, _End here_ and _Trim to the jump_ sit beside the timeline they act on. The
timeline is drawn with pictures of the clip along it, so a zoomed clip played on brings in only the picture that
comes into view and not every picture again; none is taken from beyond the end of the clip. The
graph is joined to the timeline, directly under its bar with no gap, the phases drawn on the same scale
as the marks above them; under it, headed _What the camera felt_, come the least and the most in g. The
panel's tabs share its width; _Cut_ shows the start and the end as two tiles, what is kept with the size
it will weigh, and the jump's marks as rows, each with a _Go to_; _Turn_ offers as shot, a quarter turn
and upside down as three large buttons. The foot shows what is on the file now, solid when saved and
dashed when not, with _Reset_, _Cancel_ and _Save_.

**A window of its own.** In SkyDock's own window a file is opened in a second window, apart from the board:
double-clicking a file opens it there, filling that window with only the file and the window's title bar,
and the board goes on being worked behind it, on this screen or another. One such window is kept: opening
another file while it is open shows that file in it, and stepping to the next or previous file stays in it.
Closing the file — Escape, Close, or Save once something was decided — closes that window, never the
board's. What is decided there is saved as in any window — the window closes only once the save has landed,
since closing it first would lose it — and the windows tell one another when one has saved, so the board
shows it within a moment, without being reloaded. A save that is refused leaves the file open, over the
board or in its window, with the reason on it and what was decided still there to be saved again.
One thing more: when that window is already open but under the board, asking for a file brings it back to the
front. It moves when dragged from anywhere in it that is not something to press or drag — not a button,
the picture, the timeline or the graph — and has the window's three buttons at the end of its header.
In a plain browser there is no second window to give, and the file opens over the board as before. The top names the file and lets you step to the next; the bottom holds
Save, offered only once something changed, and Reset, which clears the trim, the frame and the turn at once on screen — it is a change like any other, saved with Save, and asked about when leaving it, whichever way that is:
Escape, Cancel, the cross, or stepping to another file. A loose file is
cropped the same way as one in a jump, with no jump to give its frame or turn to.

**Trimming.** A clip already trimmed opens where its trim starts, which is the moment the copy made
from it begins, and stepping to another clip opens that clip on its own trim, frame and turn — never
those of the one just left. Dragging along the timeline moves the picture with the pointer, the frame following as
fast as it can be drawn and never left stuck when the pointer stops. Drag the ends of the timeline, or
set the start and end at the playhead. The timeline zooms with the wheel up to ten times, and
Reset brings it back to whole, shown only while it is zoomed; the playhead never leaves the clip. Either end on its own is a trim: an end with no start runs
from the clip's beginning, a start with no end runs to the clip's end. Trimming moves no
pixels: the clip is copied with its ends cut off, losing nothing. A trim always keeps half a
second at least: an end dragged stops that far from the other, and a start set at the playhead after the end
takes that end off, as an end set before the start takes that start off. The timeline waits until the length of
the clip is known.

**Trimming to the jump.** A clip whose exit was found (Where the jump is in a clip) is trimmed to its
jump in one press: from the exit, with the second before it a cut is made from, to eight seconds after
the landing, or its own end when it stops sooner — or to the end it had, when no landing was found and that end comes after the exit. A jump's panel does it to every clip
in it at once; clips with no exit found keep their trim, and the board says how many that was.

**Framing.** A mount, a strut or a finger in a corner is cut away by dragging a rectangle over the
picture: what is dimmed goes. The rectangle keeps the shape the clip already has unless another is
chosen, so a 16:9 jump is still 16:9 when handed over, and what is left is put back to the size the clip
came at, so a 4K clip stays 4K. Set on one clip, the rectangle can be given to every clip in the jump in
one press. How much the rectangle keeps is said as it is dragged, in percent — across and down on the
rectangle itself, and with the share of the picture beside it — and the trim says the share of the clip
it keeps the same way. Opened again, a clip shows its rectangle where it was saved, with its shape marked as the one
chosen; each clip opens on its own shape, never on the last one's. Photos have no frame.

**Landscape, blurred sides.** A clip that stands upright — shot in portrait by mistake, or turned
upright — can be delivered as a landscape one: the picture whole in the middle of a 16:9 frame, as high
as the clip was wide, its sides filled with the same picture blurred rather than left black. Nothing
of the jumper is cut away, and nothing is made up: a camera records only the frame it shows, so there
is no wider picture to recover. It stays through anything done to the rectangle, is taken away by its
own switch or by Reset, and like a frame it makes a processed copy out of date. A clip already
landscape is left as it is.

**Turning.** A camera mounted sideways or upside down is put right a quarter or a half turn at a time,
clockwise, by button — R turns a quarter — or back to as shot. The picture on screen turns with it and takes the shape
it will come out in — a quarter turn makes a clip portrait — and a rectangle on it is fitted again. The
turn can be given to every file of the same kind in the jump in one press: clips to clips, photos to
photos, since the two can come off different cameras.

**What it costs.** A trim alone copies the file. A frame or a turn changes the picture, so a clip is
encoded again — for quality rather than speed, on the graphics card when there is one and on the
processor otherwise, so it works on every machine — and the proxy the editor opens on is cut and turned
to match. A photo is turned without touching its pixels, by the orientation it carries, which every
viewer follows.

**Leaving with changes not saved** asks first — Escape, a click outside, Close, Previous and Next all
leave — offering to keep editing, discard or save, rather than dropping a trim somebody spent a minute
on.

Rows show the trim, the frame and the turn beside the name, dashed until applied and solid after.
Thumbnails show the picture turned. Any of these set after a file was processed makes its copy out of
date.

**What it will weigh.** Where a file's size is shown and the file is to be trimmed, framed or already
processed, the size it ends up as is said beside it, after an arrow. Once the copy is made it is the
copy's own size, as long as it was made with the settings the file has now. Before, it is an estimate,
marked with a tilde: a trim copies the stream, so it weighs the share of the clip's time that is kept;
a frame is encoded again at a fixed quality, whose size depends on what is in the picture, so the share
of the picture that is kept is only a rough guide. Turning changes no size. Nothing is said when nothing
changes. The estimate is live in the preview while the ends or the frame are being moved; the lists and the
file's details give the copy's size once it exists.

## Acting

Each dropzone and each montage offers its next step, always in the same place, and never out of order.
A dropzone is **processed**, then **uploaded**, as a whole. A montage is edited, rendered, then uploaded,
with nothing processed first: the upload opens once there is a film, and sends nothing until the
film is rendered. Once it is uploaded, the last step — emailing the link to whoever the film is for — is the
primary button, ahead of Upload again, which steps back to a quiet one. Freeing space is offered beside the upload once there is something to free.

**A dropzone's step stands beside what it deals with**: in the row that says what the folder still
owes — so many to process, so many to upload, so many on the storage — and not among the ways of
looking at the folder. It says how many it will take, and it means every file in the folder that
needs it: never the ones a search or a filter happens to be showing, and never a selection. A folder
holding a day nobody is looking at is a folder whose day is processed all the same. Only the files that
need it are prepared: a day with one file still to prepare and another already on the storage prepares
the one, and leaves the other — and its record of having gone up — as it is, so the upload that follows
is of that one file.

**A destination's page is headed as every calm page is** (see _A destination's page and Fresh files are calm_): its name and how many files it holds, a search icon, and a menu of three dots for what is set
once and left alone: changing the folder on the storage and taking the destination off the board. Under
the head, one card says where the files stand — what needs processing, what is ready to upload, what is on the storage — and which folder on the storage they go
into, with the step that moves them on, and freeing space, beside it. Its shared link is made and taken away by hand in its right panel, and only there. Like a montage's, its page has two tabs under that head, _Local_ and _On the storage_, one at a time: _Local_ lists the files kept on this machine, and _On the storage_ shows its folder up there as the same card a montage's handed-over folder is — its path and every file it holds with what kind it is and whether it is here too or only up there — with, on each row, a play button for a film and a ⋯ menu holding the file's own link and, on a file that is only up there, **Bring back**, which fetches it onto this machine again; a row whose file has a link out says so with a small link icon, which copies the link when it is pressed, and the words of every row stand in the same columns whether or not it has one. Bringing back is offered here and nowhere else, and only for a file this machine sent.

**Processing** runs on the machine, not in the page, as a background task: pressing _Process_ answers at
once, the run is shown in the panel in the corner with each file's bar, closing or refreshing the page
does not stop it, and the board stays usable meanwhile — only what is being processed is greyed. A
page opened while processing runs shows it there and updates itself when it is done. One processing
runs at a time, so one asked for meanwhile waits in the corner, saying so, and starts by itself when
the one before it ends; asking again for what is already waiting adds nothing. Each can be cancelled,
from its panel or from where it was started, and cancelling one leaves the others going: the file
under way is dropped rather than left half written, nothing more is started, the copies already
finished stay on the disk, and nothing of the run counts as processed, so processing again takes it up. Edits made meanwhile are
kept, and a jump changed while its copies were being written is not marked processed.

**Nothing is uploaded until everything in it is processed**, and what is waiting is said plainly.
An upload's progress is shown once, in its panel in the bottom-right corner of the board, whatever page is open.

**A montage's files are listed as a destination's are.** Under its steps, a montage's files are one
card headed _Its files_, listed in the same table as a destination's: picture, name, shot, size, state.

**The film.** Once rendered, the film shows above its montage: its name, how long it runs, its size, and
when it was rendered. It can be watched there, so the render is checked before it goes to anyone. A film rendered again is the one that plays. Once the montage is uploaded, what went up
is shown in its place.

## File status

Every file is in one of three states, each of which SkyDock can verify:

```
                  process                     upload
   local ───────────────────────▶ processed ───────────▶ uploaded
     ▲                                  ▲                    │
     │   its copy is gone, or what      │   the storage was  │
     └── it was made from changed ──────┴── asked and has ───┘
         (the board says "changed")         it no longer
```

- **local** — nothing current has been made from it. Either it was never processed, or it was cropped,
  turned, re-timed or replaced since. The board shows the second case as **changed**, because "never
  processed" and "processed, then altered" are different situations to be in.
- **processed** — a copy exists that was made from the file exactly as it is now. A copy whose size
  was never recorded is trusted while it is there; a copy of another size on disk is not current.
- **uploaded** — that copy is on the storage, proved by matching checksums on both sides. A file that
  went up inside an archive counts as uploaded while the archive is there.

A file freed from this machine reads as uploaded, since the storage is where it now is — and only for as
long as it is gone. Being freed is the file not being here, never a mark it carries about: one back on
this machine, however it came back, is read like any other. A jump that was freed stays freed, since
what was made from it and delivered is gone all the same.

**Footage that is nowhere is not listed.** A file freed from this machine has no original and no copy
left here. If the storage is then asked about it and answers that it is not there, nothing of that file
exists anywhere: SkyDock forgets it rather than offering a row that cannot be opened, prepared,
uploaded or freed. The jump it was the last file of goes with it, unless the storage still holds what
was delivered of that jump — a montage's film outlives the rushes it was cut from. This takes away a
record, never a file, and only ever with the storage's own answer in hand: a folder that was not
listed, a call that failed, a file of another size, or an original still on this machine all leave
everything as it was. It happens when the board is opened, silently.

**Uploaded is the end of editing.** SkyDock cannot take an old copy back from the storage, so a file
that has gone up cannot be cropped, turned, re-timed, moved or renamed here — the page hides the
controls, and the app refuses the change. It shows a lock and says why; the way back is to remove it
from the storage, over there. Putting it in the bin is not an edit and stays open: the storage keeps its own copy.

**Being listed can take a claim away, never grant one**: only an upload, which compares checksums,
marks a file uploaded; and a folder that was never listed, a listing that failed or a size the storage
would not report demote nothing (Principles).
