# The workflow

## The workflow

```
  camera ──copy──▶ originals ──scan──▶ jumps ──sort──▶ a dropzone ──process──▶ copies ──upload──▶ storage
                                                   └─▶ a montage ──process──▶ copies ─editor─▶ edit
                                                                                       render ─▶ film
                                                                                       upload ─▶ storage
                                                                                        email ─▶ whoever it is for
```

**1. Copy off the cameras.** Every photo and video is copied into a folder named after the day it was
shot; a camera's other files, such as its small preview copies, are left on it.
Inserting the same camera again costs nothing: a file already there with the same contents is skipped,
recognised by its size and time without being read again, and looked for in every day's folder, so the file is not opened to read the day it was shot: only a file that is new, or that shares its name and size with one given back, is opened for that. Listing a camera's files, on its page or before a copy, therefore reads no metadata from the card. A file this machine has already given back is
passed over the same way, since freeing is a choice and plugging the camera in again does not undo it.
That one is recognised without being read either — by the day it belongs to, the name it would be filed
under, its own or its own with a number, and its size; not by its time, which is the time it was shot
and may have been put right by hand since, while the card still holds the time it was written. An
original is never written over: a second camera's clip that has the same name as one already there —
two cameras of one make both start at the same number — is kept beside it under its name with a number.
Each file is only given its name once it is whole, so a card pulled out half way leaves nothing behind
that could be taken for an original.

**SkyDock remembers the cameras it has met, and copies from them only as told.** Once a board has been
opened, and from then on for as long as SkyDock runs, anything that turns up with a DCIM folder at its
top — where every camera keeps its pictures — is looked at. A camera SkyDock has never met asks, in a
small dialog: its name, how many files on it are not here yet, and the choice to _Copy the new files_ or
_Just remember it_, with a box, **unticked**, to copy this camera's new files automatically from now on —
unticked because a camera is often somebody else's and one file is all that is wanted. Closing the
dialog remembers the camera and copies nothing. Either way the camera is remembered, on this machine and
not in any work folder, told apart by its disk's own id where the machine gives one and else by the name it
shows. A camera set to be copied automatically is copied off the moment it is plugged in, each file on the
board as it lands and gathered into jumps once the card is done, with nobody pressing anything; one that
is not is looked at, and says how many new files it holds, and nothing is copied until it is asked: from
its page, which lists them with a box each — one file, some, or all, with a button to tick every new one — or
from the dialog itself, whose _Choose which files…_ remembers the camera and opens that page.

**A camera that hands its files over is a camera too.** Many cameras — a GoPro among them — never
show their card as a drive: they answer for it one request at a time, and only one program at a time
may ask. Such a camera keeps its pictures inside one of its stores rather than at its own top, so both
are looked at and the DCIM decides. Where the desktop makes a folder for it, it is found in that
folder. Where the desktop is KDE, which keeps the camera to itself and makes no folder, SkyDock asks
KDE — the same way the file manager does, at the same speed — and it is named by the camera's own
name. KDE is only asked for a while after something is plugged in or taken out, never every few
seconds for as long as SkyDock runs. A clip is fetched whole into a holding place, dated from the copy
here and filed like any other; one already here is known by its name, its size and its time before
anything is fetched, so plugging the camera in again reads almost nothing. A camera read this way is
slower than the same card in a reader, since nothing can be read ahead, and that is said where it is
plugged in and on its page, because a camera that is merely slow and a camera that is stuck look alike.
A desktop that neither makes a folder nor is KDE leaves such a camera unseen, and its card has to go in
a reader. The copy is shown in the corner of the board, whatever page is open, in the same panel as
files being copied in and an upload going out: every file on the card, listed before the first is
copied, each marked waiting, being copied — its own bar filling as its bytes land — copied, or here
already, and as it goes how many are new and how many were here already. Each file copied is on the
board at once, loose in Fresh files, without waiting for the rest of the card; once the card is done,
what came off it and is still loose is gathered into jumps by the gap rule, as a scan would. A file
off a camera is filed under the day it was shot, read the same way as for a file scanned or dropped
in. A file that cannot be copied — the card will not give it up, or the disk will not take it — is
passed over, marked in the list, and named when the copy is done; it stays on the card, and the rest
are copied all the same. Through KDE a clip that cannot be fetched means the camera has stopped
answering, so the copy ends there, with what came before it whole. A camera plugged in again is looked over file by file, and a file already here costs a look and
not a copy, so the looking must not be mistaken for copying it all again. The board
says what came off once it is done: how many new files and how many already there. The copy can be stopped from its panel: the file under
way is finished, whole, nothing after it is begun, every camera waiting its turn is let go, and what
came across stays on the board; the rest stays on the card for the next plug-in or Rescan cameras,
which pass over what is already here. A camera set to be copied automatically is copied
each time it is plugged in, and any camera again whenever asked while it stays plugged in — from its page, which
offers to copy what is not here yet, or with Rescan cameras, which copies every camera plugged in that has been answered for and
then scans (a camera still waiting to be asked about is left out, and so is the scan that looks through a
new work folder for the first time) — so what went missing here comes back across without unplugging anything; a camera asked
for while it is already being copied is left to that copy, unless that copy is only of files picked on it
and more is asked for: what is asked for comes next, and passes over what the first one brought. One unplugged half way keeps what was
copied whole, and plugging it in again copies the rest. Only one camera is copied at a time, in the order they came. A drive
without a DCIM folder is not a camera and is never looked into, and copying never writes to a camera. The
`._` files a Mac leaves beside each clip on a card it has touched are not media, and are neither copied
nor listed.
Where cameras are mounted is told to SkyDock when it starts, and telling it nothing turns this off.

**Seeing what is on a camera.** Every camera SkyDock has met is listed at the foot of the menu — a green dot
while it is plugged in, with how many new files it holds, and greyed as _not connected_ when it is not, like
a wifi network a phone remembers. A camera can be forgotten from its page, which asks first and touches
no file: it is then new again the next time it is plugged in. A camera that is plugged in can be
_ejected_ from the menu on its page, as the desktop ejects a drive: it is let go of — unmounted, and powered
down where the machine can — so it can be pulled out, and nothing on it is touched. It is refused while a
camera is being copied, and when the machine says the camera is still in use, it says so as the machine did.
Its page has the switch _Copy new files
automatically_, and lists every photo and video on its card, each saying how far it has got:
not copied yet, copied here but not uploaded, copied here and then put in the bin, or on the storage —
copied read by the same rule the copy uses to pass a file over, and in the bin read by the file's bytes,
never its name, which the copy may have changed: only a file of the bin of the very same size is read
through to be compared, so the rest of the card is not read at all, and what was read is remembered
while it stays the same. A card read as a drive lists its files newest first as they are reached, saying it
is still reading, and offers to copy the new ones, or to pick every file that can go, only once all have been
reached; coming back to its page does not read it again unless it has changed. Any file already copied here — not
uploaded yet, on the storage, or one whose copy here was put in the bin — can be picked and deleted from the
camera, to make room on the card, once it is proved by its bytes to be the one the board holds; a file not
copied yet has a tick too, to be copied alone, and only it has no way to be deleted, since until it is copied
the card is its only copy. A camera that hands its files over has to be gone over — read, never
copied — before it can say how many files are new or list them.

A file on a camera that shows as a drive can be **looked at from the card**, without copying it: a button on its
row plays the video or shows the picture where it is, with the arrows stepping through the files and, for a file
not copied yet, a button to copy just that one. Only what lies under the card's own DCIM folder can be asked
for, whatever address is typed, and the card is only read. A camera that hands its files over cannot be looked
at this way, and neither can a file the browser cannot play or show — which says so, and offers to copy it. The picks
on the storage are also what can be **copied back here**, which is the one thing that undoes a freeing
and is never done by plugging the card in. Deleting asks first, saying how many files and how much, and
that they go to the bin. Then each file is read through and known by its bytes, never by its name:
one in the bin against the files put in the bin from Fresh files, which has to hold that very content;
one on the storage has to be a file the board knows by its content and whose upload the records say was
checked. The storage is not asked, so it need not be reachable.
A camera read through KDE is listed the same way, but from what its copy found rather than by asking
it again: it answers one question at a time, and a card of sixteen hundred clips is minutes of them.
It is copied the moment it is plugged in, so its page opens at once; while the copy is still going
over it, what has been reached is listed and the page says the rest are coming, filling in on its own.
Nothing is deleted from it here: the check reads each file through, byte for byte, which needs the
camera readable as files — and for the same reason its page does not say which files are in the bin.
Its page says to delete on the camera itself.

A file not on a camera plugged in now stops the whole request, and the files at fault are named. Past
that, each file is its own: one shown to be copied here, or whose copy is in the bin, is moved off the
card as soon as it has been read through, without waiting for the others, and one that is not stays on
the card and is named — the others still go. Only when none can go is it said that nothing was deleted.
A file leaves the camera's list the moment it has gone. What passes is moved off the card into a folder of the bin named after the camera and the moment,
kept as it sat on the card. What decides is what the file is, by its contents, and what the records say of it: it is a file the board holds, by its bytes — copied here, uploaded or not, or freed once the storage held it. Nothing is asked of the storage when a file is deleted, so there is nothing to wait for. A file the board does not know, or one whose copy in the bin is a different file, stays and is named. The files are read a few at a time and moved one at a time, and each file being deleted
shows a bar on its own row, first for reading it through and then for moving it into the
bin, so a long delete is seen to be going. Nothing is deleted from a camera while one is being copied or
anything is being processed. A card mounted read-only cannot be deleted from: that is said at once,
nothing is moved and the bin is not touched.

**2. Scan.** SkyDock reads each file's capture time and groups files shot close together into jumps.
A scan can be asked for at any time; one run after more cameras were copied off picks up the new files,
groups them among themselves — joining a jump still in Fresh files when they fall within its gap — and
leaves every filed jump as it is. The grouping is a guess, and the board exists to correct it. A file is
known by what is in it, so the first scan reads every file through; after that a file that has not
been written since keeps what it was found to be, and only what is new or changed is read through.
When each was shot is asked likewise only of what is new or changed since it was last asked — by a scan, a copy off a camera or a camera's page — and kept until it changes.

A scan of a work folder nothing has been copied into yet finds nothing, and says so — but it settles
the folder: the originals folder is made, and an empty record is written. A folder SkyDock has been
pointed at is therefore a folder SkyDock is working in after one scan, whether or not anything has
come off a camera, and a file can be dropped straight onto the board of a fresh install.

That one scan is not left to be asked for: a work folder with no record yet is looked through the
moment the board opens on it, and the window shows only a loader saying so — no page of instructions, no
button. Then the board opens, empty or with what was found. When the look fails the reason is said, with
the way to ask again.

A scan also makes a **proxy** of every clip: a small copy, the same length at the same speed, which the
board plays instead of the full clip and which the editor later opens on. So does whatever else brings a
clip onto the board: a camera copied, a file dropped, one taken back out of the bin, off a card or off the
storage. Proxies are made in the
background; everything works without them, and a clip without one simply plays as it is. The small copy is made 640 wide as the clip is shown, so a clip stored sideways is made small by the edge that ends up across and a portrait clip is not made bigger than a landscape one; a clip already 1000 wide or less is its own small copy. Each clip
says whether it has one — only while it has none, since a clip with one is the ordinary case. Proxies are working files: never listed, never sorted, never uploaded. The small square the board
draws a file by is cut from the proxy once there is one — the same frame, at a third of the cost —
and kept, so a jump opened again is drawn from what was already cut rather than from the footage. A
file that changes is drawn again; the kept frames are a few kilobytes each and nothing is lost by
deleting them.
A server stopped half way through making them — restarted, or the machine put to sleep — finishes
them once it runs again and a board connects, rather than waiting for the next scan; what was left
half written is cleared first.
A montage is edited on the **small copy of each of its clips**, and a clip that the board trimmed, framed or
turned is edited on a small copy **cut to what the board did**: the clip's proxy trimmed, framed and turned, named
by what was done (`<name>~<what>.mp4`, so that a clip changed again has another and the old one goes), under
the proxies, for each montage. A clip the board left alone is edited on its proxy, with nothing cut. The cut
is made when the editor is opened and each time a scan, an import or a pass of proxies ends, once the clip's
proxy exists; until then the clip is listed in the library, marked as being prepared, and cannot be put in
the film, since the film could not show it as the montage has it. A turned photo's copy is the photo with its
orientation tag turned. Nothing of this is a copy of the montage's files to hand over: it is what the editor
plays, and goes with the montage.

Proxies are made on the graphics card when the machine has one that works, and on the processor
otherwise. A clip whose proxy cannot be made says so where it is shown, with the reason, and is tried
once in each pass; it is not counted among the clips still waiting for one. It can still be sorted,
processed and uploaded.

**3. Sort.** On the board, each jump is filed under a dropzone or made a montage, named once — a
person, an event. A jump is processed once it is filed.

**4. Process.** The files of a filed jump are copied into their delivery folder, renamed after the
montage or the dropzone and the time they were shot, cropped and turned as asked, and stamped so that
each file's date matches its name.

**5. Hand over.** A dropzone folder is **uploaded** whole, with no share link: one is made, and taken away again, by hand from the destination's own panel, when it is wanted. A montage's film
is **edited** in SkyDock's own film editor and **rendered**, and the montage is then **uploaded**: the film and the photos to its folder, the original videos to the backup
folder. Finally whoever it is for is **emailed** the link.

Sorting and editing are the steps that need a person. Everything else is one press, always in the
same place. A film is rendered by SkyDock in one press.
