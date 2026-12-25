# What SkyDock is

## What SkyDock is

SkyDock is the media workflow of a skydiving dropzone. Cameras come back full of videos and photos
from a day of jumping. SkyDock copies them off, works out which files belong to which jump, and lets
the instructor file each jump under the dropzone it was shot at or make it a montage — a film for a
passenger, for a boogie, for whoever it is for. It then renames and crops the files into a tidy
folder, puts them on the club's network storage, and helps hand them over.

Cameras are plain storage. SkyDock does not care which camera a file came from, only when it was shot.
Every time is on the local clock, whoever wrote it: a photo keeps its time that way, and so does a
GoPro's video, but a DJI keeps a video's time in UTC, as the format says it should, so it is turned
into local time — otherwise a DJI's clips would sit hours away from its own photos.

## Where SkyDock runs

SkyDock is installed on the machine the footage is edited on — a Mac, a Windows machine or a Linux
one — and opens as a window of its own. It carries everything it works with: the tools that read and
write video, and the one that reads and writes the dates inside files. A machine with nothing on it
copies a card, finds the jumps, prepares the files and sends them on. One thing is somebody else's
editing program and is not carried: a montage is prepared whether or not it is installed, and
opening one needs it.

**It keeps itself current.** On opening, SkyDock asks whether a newer one has been released, and
says so once if there is. On Windows and on Linux it fetches it quietly first and then asks: install
it now, or next time — saying yes is a restart, not a wait, since it is already down. On a Mac it
says which version is out and opens the page it comes from, because only an app signed for it can
replace itself there. Saying no leaves everything as it was and asks again next time. Nothing is ever
installed without being asked — a machine in the middle of somebody's day is no place for a version
that changed by itself. A machine with no way out to the internet, or one that finds nothing, opens
its board exactly as it always does.

**Nothing running is cut off unasked.** Whatever stops SkyDock — closing the window, quitting it from
the menu or the keyboard, installing an update, choosing another work folder — asks first while
something is under way, saying what: an upload, processing, a film being rendered, a camera being
copied, files coming in, a scan, freeing space, a file brought back. Keeping on working is the choice
offered first, with what stopping would cost for what is running: an upload keeps the files already sent and sends the one under way again from its start, processing leaves the rest to process again, a film is rendered again from its start, a card copy takes up the next time the card is plugged in. Only the small copies and the finding of jumps go without asking, because they take up
again by themselves. While any of them is under way the machine is kept from going to sleep, and
sleeps as usual once it is done. When an upload ends — sent or failed, not cancelled — while the window is not the one
being looked at, the machine says so in a notification, with the upload's name.

The first time it is opened it shows a welcome page of its own, before anything else: what SkyDock
does in three steps, what the work folder will hold — the originals, the copies and films, and the
record — that camera cards are only read and nothing is deleted unless asked, and one button, _Start_,
that opens the machine's folder picker on a folder of its own in the machine's videos. A quieter link
offers that folder as it is. Choosing a folder shows it with how much room is left and whether the work
of an earlier SkyDock is already in it, with _Change_ and _Open the board_; nothing is created or
changed in it until the board opens. Closing the picker without choosing leaves the page as it was —
the work never goes anywhere nobody said. The page speaks English, French or German, as the machine
does. That answer is remembered, and everything below — the originals, the copies, the
proxies, the record of it all — is under it. The bin is kept with the work, so a file put aside from
this machine is moved, never copied from one disk to another; the app's own settings, the storage
connection among them, are kept apart from the work.

**Another work folder** can be chosen afterwards, from _Work folder_ under Settings, which says
where the work is now. Nothing is copied or moved: SkyDock starts again in the folder chosen and the
board opens on what it holds — empty, or the work already kept there — and that folder is remembered
from then on. The folder left behind stays exactly as it is and can be chosen again; to take the work
along, the folder is moved by hand first. It is chosen in SkyDock's own window only, and while
something is under way it asks first, as closing does (above), saying what would be stopped.

**A work folder that cannot be reached** — on a disk that is not plugged in, most of the time — is said
as soon as SkyDock opens, with its path: try again, choose another folder, or quit. Nothing in it is
touched, and it is still the folder SkyDock opens next time unless another one is chosen. When what works
behind the window stops by itself, that is said the same way, with the same three choices: trying again
opens the board again, with what was finished still there.

A camera is anything with a `DCIM` folder at its top, wherever this machine puts such things: a
drive letter of its own on Windows, a volume on a Mac, a mount under the usual places on Linux — and,
where a camera has no drive to offer at all, the folder the desktop makes for it when it hands its
files over instead.

## Principles

Everything below follows from these.

- **The originals are never touched.** Processing makes copies. It never moves, renames or deletes a
  file that came off a camera. Correcting a jump's time changes what SkyDock has recorded, not the file.
  The one exception is a person's own choice: an unsorted file can be put in the bin, which moves it
  and erases nothing.
  A camera's own storage is only read, with one exception, also a person's choice: a file on a camera
  plugged in can be taken off it once the network storage is proved to hold it, or once its copy here
  has been put in the bin, and it goes to the bin too.
- **A folder is rebuilt only by whoever owns it.** A montage's folder can be rewritten, because only
  that montage is in it. A dropzone folder is shared by every day ever shot there, so it is never
  wiped: files in it are replaced one by one, and a day SkyDock no longer knows about is left alone.
- **An edit is the one thing that cannot be made again.** Footage can be copied again, archives rebuilt,
  a film re-rendered. The hours spent editing exist once. Every rule about a montage with an edit
  protects that.
- **Processing again is the normal way of working.** Process, look, correct a time or a name, process
  again. The second pass writes over the first and leaves nothing aside. In a montage's folder it
  removes any copy none of the montage's jumps produces any more — processing one of its jumps
  never touches another's copies; in a dropzone's folder, shared by every day, a copy
  under a name no longer produced stays on the disk but is never handed over.
- **A file's state is a fact that can be checked, not a flag to remember.** Every claim SkyDock makes
  about a file — processed, on the storage — is backed by evidence it can look at again.
- **Nothing on the network storage is ever deleted by SkyDock.** It uploads and creates folders; a file
  asked to be sent over one already there that holds other bytes is never written over, nor moved: the
  upload does not start, and says which files are in the way. One that holds the very same bytes is
  simply there, and is passed over. Taking
  something off the storage is done by a person, in the storage's own interface. SkyDock's part is to
  notice. A link is not a file: taking a link away leaves what it pointed at exactly where it was.
- **Not knowing is not evidence.** When the storage did not answer or a check failed, SkyDock keeps what
  it last proved rather than assuming the worst.
- **Nothing in the background holds the board, and all of it is seen.** Whatever SkyDock does that takes
  longer than a blink — scanning, copying in, processing, making small copies, finding a jump, uploading,
  rendering a film, freeing, bringing back, deleting off a camera, checking the storage — runs beside the board, never
  in front of it: the window answers a click, a drag or a change of page at once, whatever is under way,
  and a task that is working on the disk gives way to a copy the person is watching. Every one of them
  is shown live in the small window at the bottom right, whatever page is open: each file with its own
  bar when the task is about files, and otherwise one bar saying what it is doing and how far it has
  got. Each can be folded down, none has to be waited for, and the ones that end leave a line in the
  transfers' history. A task that fails says why there until it is put away. A task holds only what it
  works on: while a montage is processed, uploaded or rendered, what would change that montage — or that
  place — is greyed, saying which task to wait for, and everything else on the board stays as usable as
  ever; opening the film editor is never held. This is the rule every new background task answers to
  before it is built.
- **A wait that lasts is said.** Whatever the person asks for — moving files, making or deleting a jump,
  taking files back, freeing space, a page on its way — the board answers at once, and
  if the answer has still not come after 300 milliseconds it says so: a thin line moves under the header and
  the footer says in words what is being done, with a turning ring, until the answer lands. Something that
  is answered sooner shows nothing, so a quick action never flashes. What is only waiting is never
  held: the rest of the board stays usable, and a task long enough to be a background task (see above)
  has its own window and words instead, and does not use this line.
- **Uncertainty costs time, never a delivery.** When SkyDock cannot tell whether two files are the same,
  it sends the file again. When it cannot prove a copy is on the storage, it will not delete the local one.

## Languages

SkyDock speaks **English, French and German**. It speaks the one chosen under Settings — EN, FR or DE,
each named in its own language — and, until one is chosen, the first language the machine asks for
that it speaks, else English; the desktop window asks in the system's language by itself. The choice
is kept on this machine, and the page is drawn again in it at once, from the server as well, so what
the server says comes back in it too. What SkyDock writes to the disk or the storage is never
translated — file and folder names, zip names, the storage's lists — nor is the passenger email,
which is the club's own words and written in its own template. Every sentence the app shows is there
in each language; one missing is a fault.

## Not built

Worth knowing, so nobody goes looking:

- **SkyDock never sends email.** A person sends it from their own mail.
- **Every photo is handed over.** There is no choosing which photos go into the archive; the
  montage takes the videos only.
- **The film editor cuts and crossfades; it does nothing else between clips.** Clips follow each other cut to cut, with a gap of
  black between them, or with a crossfade: no other transitions, no colour work, no speed ramps (a clip has one speed), no zones laid out by a template.
- **Nothing is ever doubled on the disk.** A clip copied into another jump is still one original; each
  jump it is in makes a processed copy of its own from it.
- **A dropzone can be created, not renamed.**
- **No logo is burnt into the copies.** A club's branding is in its film templates, on the film;
  putting it on every clip would mean encoding every clip again, and the originals handed over are
  meant untouched.
- **Two machines do not share one work folder.** One machine works in a folder at a time; nothing
  stops a second from opening the same folder over a network share, and nothing makes that safe.
- **A scan, proxies being made, and freeing are not stopped half way.** A scan reads only what is
  new; proxies are made behind everything and cost nothing to leave running; freeing deletes only
  what it has proved, one file at a time, and is quick once proved.
- **Nothing comes back from the storage on its own.** Its list of montages is read and its videos and
  photos are streamed to be watched; a file is only saved here again when somebody asks for that one
  file back.
- **Archives are made only by uploading a montage.** The originals cannot be backed up ahead of the film.
