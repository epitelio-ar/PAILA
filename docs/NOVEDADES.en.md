# What's new in PAILA

What changed in each version, in a few words. The newest is at the top. PAILA shows the one for the version you have in Settings → Updates → What's new.

<!-- The English version of docs/NOVEDADES.md: every version needs its entry in both files, with the same "## X.Y.Z · day/month/year: title"
     header (the date stays day/month/year). The title is what the new-version notice shows: up to three short things, separated by commas. Simple points: short sentences that say what changed and what it's for, no jargon
     and no bold. Leave out what changes nothing for the person using PAILA. npm run version:subir checks both. -->

## 1.5.0 · 30/12/2026: a new NAPIA

- NAPIA has its menu at the top and one screen for searching: type what you're missing, bring a list, ask for a whole album or retry what didn't turn up.
- You choose with checkboxes and download with a button. What you already have in good quality comes unticked.
- If you misspell an artist, NAPIA shows you the one it looks like, and you can still search for what you typed.
- If a track is out there but not the way you asked for it, you see which versions there are and choose which one to download.
- Downloads are shown in a single list, with what arrived, what's missing and what you need to choose.
- When a list is done, PAILA makes the playlist for you in the same order. You can also do it from NAPIA's History.
- In the Inbox, a track with the same name as one of yours but a different length arrives unticked, with a note.
- Tracks with no cover inside show the image from their album's folder.
- A track's details no longer cut off the quality figure.

## 1.4.0 · 29/12/2026: Home for listening, Fix in parts and a new Inbox

- Home is for listening: the last thing you played, what arrived, your albums and your playlists.
- Fix suggests one thing at a time. Below it you choose whether it's duplicates, bad sound, names or folders that bother you, and each part is applied on its own.
- The Inbox shows what's new first. You can listen to your copy and the one that arrived, and choose which one to keep. With an album, you choose track by track.
- If you keep a loose copy instead of the one from an album, it takes its folder and any data it's missing.
- An album moves whole or waits whole.
- PAILA tells you if a playlist file in your folders is going to stop finding tracks.
- What you untick stays unticked when you apply.
- After you undo, duplicates show up again.
- The beat grid is on the side, and you can analyze it from Tracks, an album or a playlist.
- "USB stick and phone" replaces "Take your music along": you choose tracks and it copies them.
- The trash and old backups are emptied from Fix, in Space.
- When you start, PAILA looks for your music on its own.

## 1.3.0 · 27/12/2026: a new menu, your albums and artists at hand, and more careful Duplicates

- The menu is new: Home, Your music, Inbox and Fix at the top; your tracks, albums, artists and playlists on the side. Everything you used to do is still there.
- A new albums screen, with every cover and a page for each one, and another with your artists.
- "Playlists" is a single line on the side. The ones you pin stay in sight below it.
- Now playing has the cover, the grade and what comes next in one list. If nothing is playing, it offers something to put on.
- New colors for PAILA and NAPIA, and the dotted texture only on the side.
- Apply is a single window, with the same number from start to finish.
- Each number is the same on Home, in the menu and on its own screen.
- Duplicates only ticks identical copies on its own. The ones that sound the same are up to you.
- Before sending a copy to the trash, PAILA checks that the one you keep is on the disk, can be read and is the same one you chose. Before, with a disk unplugged, the only copy at hand could go.
- A mono version and a stereo one are no longer taken for the same track.
- What you choose by hand in Duplicates is saved, even if you close PAILA.
- You can undo a single thing you applied, without rolling back everything else.
- Saving data to WAV, AIFF and some odd MP3 files no longer loses what they had.
- PAILA also recognizes tracks by the code they carry inside.
- If you rename a file by hand, PAILA doesn't mistake it for another one, and it doesn't analyze a track again just because you changed its data.
- Choosing how to organize your folders no longer freezes the window when you have a lot of music.
- When you start, you can say you have no music yet, or open just NAPIA.
- What NAPIA downloads inside your music waits in the Inbox until you move it in.
- NAPIA correctly counts what it downloaded and what's missing, and names with accents aren't repeated.
- The bar for a version being downloaded now reaches the end when it finishes.
- On Mac: another disk with the same name is no longer taken for the one with your music, and a ZIP with a password always says so.

## 1.2.0 · 25/12/2026: PAILA comes to Mac, and the waveform plays when you drag it

- PAILA is now available for Mac too, as a test version. It isn't signed by Apple yet: the first time, you need to allow it in Settings, under Privacy & Security.
- Dragging the close-up waveform now plays the track under your hand, forwards and backwards, like a record. Hold still and it goes silent. With "High fidelity" on, or while PAILA is applying changes, dragging is silent.
- With "High fidelity", if the sound device is disconnected or another program takes it, PAILA tells you and keeps playing through the normal output from the same spot. It stays off for now and comes back on its own the next time you open PAILA. Before, it kept skipping tracks without playing.
- If you open PAILA without your "High fidelity" device connected, it plays through the normal output and your choice is kept.
- Turning "High fidelity" on or off no longer changes the device you had chosen.
- Changing the language while "High fidelity" is playing no longer leaves the music playing with no way to stop it.
- With "High fidelity", play works again after the last track ends.
- "See the grid full size", and turning "High fidelity" on or off, no longer start a track that was paused.
- Jumping almost to the end of a track no longer skips to the next one. It happened with some FLAC files.
- Some M4A files showed fewer kbps than they have and could get an unfair grade. Now PAILA measures the actual sound.
- A track that couldn't be read because of a passing problem is no longer marked with an error forever.
- After applying, PAILA tells you what happened to each change you asked for: applied, failed or no longer needed.
- If something was left halfway because a file was in use or the disk was full, PAILA carries on by itself once that clears. If it can't, it tells you where the original is and you can leave it for review.
- A ZIP with a password says so, instead of telling you to download it again.
- Removing tracks from a playlist can be undone from History.
- Undoing something on a playlist you deleted can no longer touch another playlist.
- If only another version of a track turned up, NAPIA says so. Before, it said "not found".
- NAPIA doesn't count a track as "arrived" until it's in your folder: it tells you, and moves it when it can.
- If the Soulseek password is wrong, NAPIA says so. Before, it said "Connection refused".
- If several NAPIA lists finished while PAILA was closed, you get a single notice for all of them.

## 1.1.14 · 24/12/2026: the numbers match, NAPIA does not lose lists and the waveform moves smoothly

- If you use PAILA without your own AcoustID key, from 1 January 2027 (UTC) it stops recognizing tracks by their sound. The key is free and you enter it once in Settings, under “Your personal key”.
- “Sound bad” and “You're missing” give the same number on every screen. Before, each one did its own count.
- “You're missing” no longer counts tracks you already have, and adds the ones that were missing without being listed. That is why the number may change.
- “To apply” counts only what you chose. Before, opening Organize could add changes suggested by PAILA.
- In Improve quality, what you change shows right away. If the new copy also turned out bad, the track goes back to the list.
- Complete albums also shows the albums PAILA cannot find online, with the tracks you wrote down yourself.
- With “High fidelity”, the waveform and the beat grid move as smoothly as with the normal output.
- While you drag the beat grid, the track stops. When you let go it continues from there.
- With “High fidelity”, if you jump to another point while paused you no longer have to press play twice.
- You can apply changes to the track that is playing without PAILA getting stuck. With “High fidelity”, the music goes quiet while it lasts and comes back at the same second.
- “See what it is doing” says which step the Apply is on and how many changes are left.
- The picture of an album folder comes from the cover its tracks already have, and not from another edition.
- A cover that fails once is tried again. Before, the track was left as if it had none.
- A damaged file or a drive that does not answer no longer keeps PAILA waiting forever.
- If PAILA cannot finish something that was left halfway, it tells you and says why. Meanwhile it does not let that track be touched, and emptying the Trash does not delete what it still needs.
- NAPIA no longer loses a list, the history or the settings if the connection drops, it closes at the wrong moment or a file is busy.
- A list that fails no longer stays “in progress” forever: it gives the reason and you can retry or remove it.
- If you ask for the same track from two albums, NAPIA downloads both. The second appears in another list, with “(other album)” in its name.
- NAPIA looks for the version you ask for. Before, it swapped live tracks or demos for the studio one without telling you. That is now an option, “Look for the studio version instead of the one you asked for”, and it comes turned off.
- Resuming an album that was cut off no longer leaves repeated tracks in the Inbox.
- If a file NAPIA downloaded is not music inside, it sets it aside in “descartados”, tells you and looks for another copy. If it could not check it, it says so.
- Security: to read your music, PAILA opens only music and cover formats. A file disguised as a track can no longer make it connect to the internet. Electron, the base of the program, was updated too.
- Before updating its data to a new version, PAILA saves a copy in the backups folder.

## 1.1.13 · 23/12/2026: the top bar applies only what it shows, and undo works even after deleting for good

- The top bar now applies, discards and deletes only what it shows. Before, outside Organize, the Apply button also took what Organize had suggested on its own and you had not chosen; with “Delete permanently” ticked it could delete more files than it said.
- “Discard all” discards only what is in “To apply”. What Organize suggests, what failed and what you unticked each have their own button.
- If the list changed between the moment you saw it and the moment you pressed Apply, or while it was being applied, PAILA leaves that row untouched and tells you to look at it again.
- Undoing an Apply in which you deleted something for good now works: PAILA undoes everything else and first tells you how many files will not come back. Before, the History got stuck.
- If you cancel an Apply with “Delete permanently” ticked, nothing is deleted for good: what already went to the Trash stays there and a notice tells you so.
- The summary of each Apply says how many files were deleted for good, instead of saying they went to the Trash.
- What you chose by hand and then discarded no longer comes back marked as chosen.
- Duplicates, Folders, Covers, Space and ZIP and RAR say “it is already in what you are going to apply” only for what the bar will apply. What Organize suggested carries the label “Suggested by Organize” and can be added with a button.
- What you accept in Track ID stays in “To apply”.
- The backup notice, in the Apply question, counts only the files that Apply is going to write.

## 1.1.12 · 22/12/2026: the Soulseek password encrypted, the history of what you share and progress for a whole album

- NAPIA now stores the Soulseek password encrypted with your Windows account, instead of leaving it written in a file. If NAPIA created the account, it does this on its own: the first time you open it, it stores the password encrypted, and the next time it removes it from the file. If you entered your own account, it asks you once.
- NAPIA has a new screen, “What people take from your folder”, reached from Share: the history of every track someone finished downloading, day by day, the most downloaded ones and the list of what you share right now, with a search box.
- That history is no longer deleted over time: before, NAPIA kept deleting the oldest entries.
- If you mark a folder as private in PAILA while NAPIA is open, NAPIA stops sharing it on its own: it pauses uploads and restarts the connection in less than a minute. If it is downloading something, it waits for that to finish, and meanwhile nobody can download anything from you. Before, it kept sharing the folder until you closed and reopened NAPIA.
- When downloading a whole album or folder, NAPIA shows progress file by file. Before, the screen looked stuck until the end.
- PAILA’s Home says how much space the trash takes and how many files have no other copy, and no longer invites you to empty it: the button takes you to see what is inside.
- The notice about the personal AcoustID key now also appears in “Album, year and track number” and in the Inbox.
- The Apply bar, in Organize, is cleaner: the button is at the top right, and the warning about files with no other copy only shows when you tick “Delete permanently”.

## 1.1.11 · 22/12/2026: Complete from the internet no longer takes data from another artist

- When PAILA recognises a track by its sound, it now only takes the album, year and track number from recordings by the same artist and of a similar length. Before, it could take them from a song by another artist with the same title.
- The original year no longer comes from a song by another artist either.
- If you had an unticked suggestion that came from a song by another artist, PAILA removes it from the pending changes by itself the next time Organize searches the internet. What you ticked or changed by hand is left alone.
- PAILA would rather suggest nothing than suggest something that isn't yours: some tracks will get fewer suggestions than before.
- What was already written to your files is not corrected by this version alone.

## 1.1.10 · 21/12/2026: the trash tells you what's inside before you empty it

- Empty trash now shows what's in it, split by where it came from: your versions that PAILA swapped for another, the tracks you removed yourself, duplicate copies and the rest, with how many files each is and how much space it takes.
- Next to each part it says how many files have no other copy in your music. Those start unticked: nothing is deleted unless you choose it.
- If you choose something that has no other copy, a warning says how many files are gone for good and how many History entries you'll no longer be able to undo.
- You can empty just one part, for example the duplicate copies, and keep the rest.
- If nothing would be lost, emptying is still a single step.
- PAILA plays it safe: a duplicate in another format (an MP3 and a FLAC of the same track) still counts as having no other copy.
- "Delete for good", when applying changes, also warns how many tracks have no other copy.

## 1.1.9 · 18/12/2026: each album's own screen, an Inbox that keeps albums whole and a smooth waveform

- Clicking an album anywhere (the table, the details, Now playing, a track's menu, Home) opens its screen: the cover, the year, the length, the grade, its tracks in order and the missing ones, with buttons to play it, queue it, make a playlist or see it in Your music.
- Clicking an artist opens their albums as covers, sorted by year, and their loose tracks.
- In the Inbox, an album that arrived together moves together to your Music, into its folder inside Recibidos, even if some tracks look like ones you already have. What arrives later from that album goes to the same folder.
- Tracks marked "to check" or "don't qualify" can also be moved to your Music, one by one.
- When moving tracks from the Inbox you can make a playlist with them.
- The Now playing waveform runs much smoother: it is drawn once and then only moves.
- The beat grid has its own screen in Tools, for a track, an album, a playlist or the ones missing it.
- In «To apply» you see the cover each track has and the new one, side by side. You can leave any change as it is for a single track.
- NAPIA: a track with a guest artist ("feat.") now arrives with the rest of the album. In Downloading, the status is no longer cut off, and it says "Queued" while the track waits its turn.
- Some freezes are gone: the History no longer rebuilds itself with every change that doesn't concern it.
- Some MP3s downloaded with NAPIA failed on every Apply ("MPEG audio header not found"). Not anymore.
- An Organize move that was no longer needed failed on every Apply: now it warns once and is removed.
- NAPIA, Sharing: PAILA's trash and backups, Ableton projects, voice notes and the folders you marked in PAILA as Unreleased, Production or Exclude are never shared. The screen says what stays out.
- NAPIA, Sharing: a request that never started uploading no longer shows as "being downloaded from you" for hours.
- NAPIA, Sharing: with the window closed, it also asks the router to open the port.
- An Opus file saved as .mp3 (with an MP3 tag stuck in front) no longer passes as MP3: Fix suggests the right extension.

## 1.1.8 · 16/12/2026: covers only where missing and the beat grid at hand

- In Covers, when some tracks of an album already have a cover and others don't, you choose: the new one on all, the new one only on those without, or on those the cover the others already have. Useful when the cover from the internet comes with different colors.
- Hovering over the card of a running job (for example, Looking for covers) no longer underlines its texts as if they were links.
- "Calculate the beat grid" is always in each track's menu, also on small screens, for one or several tracks.

## 1.1.7 · 16/12/2026: a menu for every track, a queue that covers nothing, and go to the album

- Every track has a «⋯» (and right-click) with everything you can do: play, play next or at the end of the queue, play the album, see the details, go to the album or to each artist, add to a playlist, show in folder and the tools. It's in Your music, the queue, the details, Now playing and every screen that names a track.
- Adding to the queue no longer opens the queue over the details: the queue button lights up and a notice says which track went in.
- The queue and the notices open to the left of the details and no longer cover each other.
- Several selected tracks can be played or queued together, also by dragging them onto the queue button. Tracks in the queue can be moved up and down.
- The queue skips tracks whose file went missing, and a track played from another screen plays on its own, without continuing with a list you weren't looking at.
- Clicking the album or the artist in the table takes you to exactly that album or artist, and albums stay in order (also double albums and tracks like “2-05” or “A1”).
- A broken cover shows as the small cover or the initials, not as a broken image.
- When you close PAILA with a long job running, it can keep going in the background next to the clock, tells you when it's done and closes itself.
- The quality grade is fairer: variable-quality MP3s and OGGs are measured by how high the sound reaches, a good grade never says “sounds like an MP3”, and what PAILA converts doesn't count as downloaded.
- Tidy suggests moving loose stems from other programs to “Stems (PAILA)”, each into its song's folder.
- In Duplicates, another take of the same song no longer counts as a duplicate.
- NAPIA: Downloading also shows an album's whole folder, with full names on two lines.

## 1.1.6 · 15/12/2026: faster, clearer NAPIA, and names fixed by fingerprint

- NAPIA no longer waits two minutes between one list and the next: it searches as soon as it can, without going over Soulseek's limit.
- Downloading shows everything at a glance: big numbers that filter (in progress, to download, arrived, not found) and every track of the list in view.
- A track waiting its turn can be removed from the list with an X.
- If someone keeps a track in their queue for a minute without sending it, NAPIA tries another person without stopping the list.
- Improve quality is no longer treated as an album, and downloading an album's whole folder has a 2-minute cap.
- What couldn't be found last time goes to the end of the list.
- A single fake file no longer sends everything that person shares to the back, and the quiet start of a long track no longer makes it look fake.
- NAPIA's History can be cleared.
- “Search another way” searches the artist and the track's keywords, without requiring the whole title in the file name.
- NAPIA notes how each download went (how long finding, queueing and downloading took), to improve what takes longest.
- NAPIA's Settings have “Made with”: credit to sockseek and Soulseek.NET, the free programs it uses.
- In PAILA, a FLAC made from an MP3 just like yours no longer shows as an upgrade: it shows your file's grade and why.
- Official names uses the sound fingerprint to fix wrong names: artist and title swapped, the title stuck inside the artist, or a misspelled title.
- The track table squeezes text before hiding a column, and in booth mode keeps Grid, BPM, key and grade in view.
- On Home, the tracks you left as they are show in each section and can be brought back one by one.
- Fillers like “[unknown]” show as empty everywhere in PAILA, and folders left with only their cover show up for cleaning.

## 1.1.5 · 14/12/2026: tidier Settings, redesigned NAPIA and a table that fits on a laptop

- Settings is organized in seven categories, with a search box. The left bar fits whole on a laptop screen, no scrolling.
- The track table fits whole on a laptop: every column in view, no sideways bar. Artist and title take the spare room.
- In a track's details, "See the grid full size" opens it in Now playing, paused on the first beat.
- In Now playing, the close-up waveform shows as soon as it's ready, also on long mixes and with the track paused.
- Cut-off titles (for example "…on Bike Day" instead of "…on Bicycle Day") are proposed in full in Official names.
- Improve quality no longer offers the impossible: what is already at the top of its format stays out, with "Send to NAPIA anyway" if you want it.
- NAPIA has five sections on the left: Search, Downloading, History, Sharing and Settings. The download progress shows from any of them.
- Sharing in NAPIA has simple levels (Little, Normal, A lot or Custom), and it can be changed while downloading: it applies when it finishes.
- NAPIA's History shows each batch folded, with what arrived, what couldn't be found and how to search for it another way.
- NAPIA remembers for two weeks what nobody had on Soulseek, and downloading a whole album adds the complete folder.
- NAPIA checks for new versions when it opens, shows the download right away and tries up to four simpler searches when a track doesn't show up.

## 1.1.4 · 14/12/2026: smoother, new grid and always sharing

- PAILA runs smoother: Home, Genres, History, Organize and the collection check no longer freeze the window.
- The grid in Now playing looks like a DJ program: a continuous three-color waveform (lows, mids, highs), a fixed center cursor, marked bars, wheel zoom and drag to move. The waveform below is now a thin reference.
- Quality no longer contradicts itself: a track that reaches the top of its format says "reaches the top" in green, and "sounds like ~N kbps" only shows with a low grade.
- Covers: the new one goes to the whole album or to none, and a worse one than yours is never proposed (smaller, or a scan).
- Settings has a settings search, an index and collapsible sections.
- The track table no longer has an extra horizontal bar on large screens.
- Scrolling no longer gets stuck or bounces.
- NAPIA: the search box is always on top and what you search is added to the batch on its own; the logo takes you home; clicking an album opens it.
- NAPIA can keep sharing with the window closed, from an icon next to the clock, and start when the computer starts (if you choose). It also shows what you share and what was taken today.
- Ctrl+K finds your albums.

## 1.1.3 · 14/12/2026: a tidier Home

- Home shows the quality of your music once and in little space, next to the state of your collection. "Keep listening" only shows when something is playing.
- When PAILA opens, Home shows the counts from last time while it redoes them, instead of "counting…".
- Analysis no longer shows the done check when tracks are missing: it says how many are still to listen to.
- The update bar moves along with the download.

## 1.1.2 · 14/12/2026: the Inbox and NAPIA albums

- In the Inbox, new music is grouped by album ("New: Artist - Album · 9 tracks"), with one button to move the whole album. You can use it while it keeps comparing what arrived.
- A whole downloaded album stays together: it goes into your Music in its own folder, and Tidy up doesn't split one track from the rest of the album.
- The Inbox no longer pairs a track with a short audio clip that has nothing in common with it.
- NAPIA says what each track is doing: searching, waiting its turn, in the queue of whoever has it, or downloading. If whoever has it doesn't start sending it, it says so instead of "couldn't connect".
- "Album, year and track" takes about 10 to 15 minutes instead of an hour: it asks MusicBrainz about many tracks at once.
- "Same audio as…" in the Inbox opens that track, and "NAPIA finished…" takes you to what arrived.
- The requests and albums screens no longer freeze when they open.

## 1.1.1 · 14/12/2026: lighter while it works

- Finding official names takes about 20 minutes instead of an hour: Discogs and Deezer only get the tracks the other sources didn't solve. The screen no longer freezes while it searches.
- The strip of a running job can be clicked: it shows each source, how much is left, its pace and when it will finish, with Cancel.
- The Inbox compares incoming tracks without freezing the window, even when many arrive together. Finding covers, Take and What's missing don't freeze it either.
- A copy with the same audio as yours is no longer rejected for a few extra seconds of silence at the start or end. The same rule applies to the Inbox, Duplicates, NAPIA and Better quality.
- NAPIA says "Shared, but not in the quality you asked for" instead of "Nobody has it" when that's the case. If a search didn't come back whole, it says so and repeats it.
- The beat grid can be calculated for one track, several or an album, from the track panel or by right-clicking in Your music, without making a playlist.
- In How your collection is doing, each row says what's happening; "done" only shows when nothing is left.
- Clicking the summary of a finished job ("New covers for 21 albums") takes you to those albums.
- The ear on Home shows whole, the spectrogram label isn't cut off, and a 24-bit FLAC that reaches the top no longer shows as cut.
- Bringing lists from a CDJ USB stick shows the real name of each drive that has Rekordbox.

## 1.1.0 · 14/12/2026: background analysis and NAPIA on a single connection

- PAILA analyzes new tracks on its own, in the background. It goes slower while you use the computer and pauses on battery. You can turn it off in Settings → Analysis.
- If a track has both the Rekordbox grid and PAILA's, you see the one that lines up best with the beats. PAILA's grid has fewer shifted lines and puts the 1 of the bar in the right place.
- NAPIA logs into Soulseek once and uses that connection to search and download. It chooses better who to download from: the full FLAC before the light one, and slow sources last. With "Check the list" you see what it will download for each track before starting.
- NAPIA can share a folder you choose on Soulseek, music only, with a limit of 2 uploads so it doesn't clog your connection. It comes turned off.
- Separate vocals uses new models, chosen by ear, that are faster and separate more cleanly. When splitting into 4 parts, each track goes into its own folder.
- Track ID tells instrumentals and acapellas apart and doesn't mistake a loop for another track. It also names the tracks in your library that have no name.
- Take along can copy all your music in folders by artist and album, for a USB stick, the car or your phone.
- In Organize, Names and tags, Genres and Covers look things up online from the same place, each with its progress strip.
- Every screen's design was reviewed. Numbers match between screens and names match the sidebar. There are fewer strips at the top, and the one for the last thing done goes away after 10 minutes. Exporting a list has a single button, albums to complete are in Sound → You're missing, and the Take along destinations are in the left sidebar. In Duplicates, the options that don't delete come first.
- "Delete permanently" deletes only what that Apply created. A database from a newer version of PAILA opens read-only.
- Organize shows up right away (it used to take about 7 seconds), Sound no longer freezes the window and NAPIA opens faster.
- With the computer idle and plugged in, PAILA checks overnight that no FLAC is damaged. You can also check by hand.
- If a track has the year of a reissue or a compilation, PAILA suggests the year it came out, unticked.
- AcoustID and Discogs are used with your own key, stored encrypted, and each piece of data says where it came from. Last.fm is no longer used: its terms now require a paid account. Genres still come from MusicBrainz and Discogs.

## 1.0.9 · 10/12/2026: searches that gave 0, and deleting both in Duplicates

- Soulseek hides some searches (for example Gorillaz or "Prince Purple Rain"), and NAPIA said "nobody has it". If a search comes back empty, NAPIA retries it another way and hundreds of copies show up.
- NAPIA searches 5 tracks at a time instead of 2. Measured, it's almost twice as fast and Soulseek doesn't slow it down.
- The round NAPIA does at the end with what it didn't find is now called "Deep search".
- In Duplicates, "Delete both" (or "Delete all") sends every version to the trash.
- In A/B listening in Duplicates, the bar works with tracks of different length and each button shows only its row's letter.

## 1.0.8 · 09/12/2026: a screen-by-screen review

PAILA was reviewed screen by screen, with more than 50 fixes. The main ones:

- In Organize, "Apply 35 changes" applies those 35, not everything in the top bar. It asks before deleting for good, and tells you what couldn't be done.
- In Space, Fill in from the internet, Genres and Folders → Playlists, ticked items come first and "Show more" says how many ticked ones you can't see.
- Among versions in Duplicates, choosing which one stays sends the others to the trash. With three or more they start ticked: untick the one that is another version (live, other lyrics).
- Folder proposals use the main folder you already have, and Home, Organize and Organize folders count with the same rule.
- Grades, keys and problems count only what is in your music today, not the trash or what went missing. Home and each screen show the same number.
- What you unticked stays unticked when you come back (Fix names, Silences, Covers). What you marked "Ignore" in the Inbox doesn't leave with "Set aside", and "Leave as it is" is kept in Improve quality.
- Buttons that didn't respond: the High fidelity box opens the sound output, "Show the other 3" works in the Trash, Listen to a playlist plays the whole list and Space presses the button you reached with the keyboard.
- The new version notice shows what the new one brings and has a single button to download and install it.
- The search box at the top says where it searches and lets you run the same search on all your music.
- These can be cancelled: extracting ZIPs, listening to a set, checking for the server and downloading models.
- Trash and History update by themselves. Old replacements that can no longer be undone go to the bottom, folded.
- What used to fail silently now shows a message with the reason.

## 1.0.7 · 09/12/2026: one box to search and download, and discographies

- PAILA and NAPIA have a box to search for a track, an artist or an album, even misspelled. What you already have shows first, then what can be found. Enter downloads the best version.
- When you search an artist you see their albums (studio ones checked, live ones apart) and can download the ones you're missing, each in its own "Artist/Album" folder. From an album you half have, it downloads only what's missing.
- You can add requests to NAPIA while it downloads. You also choose the minimum grade for downloads (B, A or A+); what doesn't make it isn't kept.
- If you imported the same list twice, they merge into one, and when you import it again PAILA offers to update the one you have. With "Both", the requested version shows up in its list and is included in "Download with NAPIA".
- "Missing or low quality" is now called Improve quality and shows only what sounds bad. You choose from which grade it counts as bad, and the whole app follows it.
- Each grade is explained, from A+ ("Better than a CD") to F ("Awful"), with what happened to each file and whether it's worth replacing.
- "Bit perfect" is now called High fidelity. PAILA takes the sound card for itself and sends it the file as is. The ⓘ explains what changes while it's on.
- Clearer wording: "Stop" instead of "Cut", the details panel without loose technical terms and "Sounds like" without numbers. The guided tour reaches Settings.

## 1.0.6 · 08/12/2026: where each downloaded track went, and NAPIA without batches

- In Sound and in NAPIA you see where every track that arrived went, which of your versions it replaced and how to undo it, and also the lists that were left unfinished. What arrived and is no longer there goes back to the missing list.
- A click on a track's name opens its details, to view or edit them, from Duplicates, the Inbox, Replace and the other screens.
- "They aren't repeats" and other buttons that froze the window for a second now respond right away.
- In Fix names, the number of changes follows your way of writing. "Strict" shows up apart.
- Capitals follow how the label published the artist, for example "MC", "DJ" or its own mix. In folders without tags, PAILA notices when artist and title are swapped and fixes them.
- Writing track tags is 35 % faster.
- With a very busy computer, PAILA sometimes thought another program had touched a file it had just written and rejected the change. That no longer happens.
- If the details say 100 BPM, the grid no longer comes out at 200.
- NAPIA searches and downloads all the time, without waiting for a group to finish. Fake or slow tracks go to the end and are tried again in other ways, until there is nothing left to try. If it stops, it picks up where it was.
- NAPIA uses the new sockseek, which finds almost three times as much in the deep search, and recognizes names written differently (for example "Lali").
- Every screen uses the names in the menu, sentences that promised things PAILA doesn't do were fixed, singular and plural come out right ("1 track", not "1 tracks") and the English version is complete.
- NAPIA has its menus and your account window in Spanish, and the nose in its icon is sharp. It no longer stops thinking there is no internet.

## 1.0.5 · 08/12/2026: the same artist written differently, and real delete

- The same artist written differently is joined under the spelling you use most: "Alma Fuerte" and "Almafuerte", "KAS:ST" and "KASST", "Pibes Chorros" and "Los Pibes Chorros". A leading "Los" or "The" can be added but is never removed.
- What NAPIA didn't find is searched again, leaving out the artist and what's in brackets. That finds artists Soulseek hides, misspelled names and titles with extras like "(2019 Remaster)".
- To find albums under another name, NAPIA tries the name joined ("Alma fuerte" → "Almafuerte") and then the album alone, and tells you whose name it's under (for example, a live album under a pseudonym).
- If a request says "Anabel - Los Gardelitos", NAPIA searches it the right way round.
- If the connection drops, what couldn't be searched is left for next time and is no longer marked "Not on Soulseek".
- WhatsApp audios, separated stems and your own takes without an artist are no longer sent to NAPIA.
- The Trash has "Clear" at the top, with a single confirmation. When applying changes you can tick "Delete for good", and the button turns red.
- Fill in from the internet recognizes the recording by how it sounds and picks the original album, not a live one. For a folder of one album, every track gets the same album and year.
- In Organize, Organize folders and Edit several, you build the file name from blocks in any order.
- In Duplicates you choose which folder to search, and among versions you choose which one stays and mark which are the same. The final notice counts what you see.
- Inspect a track shows the main things on top (cover, grade, format, BPM, Listen) and the rest in collapsible blocks, with easy-to-read dates and numbers.
- Take along shows the USB drive first, remembers your last tab and has shortcuts to DJ software and another computer. When copying to a phone, the bar moves as each file arrives.
- Convert handles several tracks at once. Formats almost nothing reads (WMA, OGG, Opus) convert from Space → Awkward formats.
- Covers are searched in one place (Albums and covers), notices don't repeat and jobs that finish fine fold into one line.
- FLAC files without padding can be written now. Last.fm (now paid accounts only) is skipped without showing an error.

## 1.0.4 · 05/12/2026: fixes in Duplicates and in NAPIA downloads

- In Duplicates, "Keep this one" always works (before, in some groups you had to untick a box first). "Leave as is" is now "They aren't repeats" and no longer wipes what you chose in other groups.
- With "bit perfect" on, PAILA couldn't rename the track that was playing. Now it lets go of it for a second, changes it and carries on where it was. "Bit perfect" is now called "Untouched sound" and explains what it's for.
- The "Searching for covers" notice takes you to its screen.
- Organize everything says when it's still searching the internet: it tells you how many changes it suggests so far and that more will come.
- KAS:ST is written that way even if the file says KASST or Kasst.
- NAPIA no longer stalls at the end of each batch. If someone sends a track very slowly, it cuts it at 3 minutes and looks elsewhere.
- If your list has 3 or more tracks from the same album, NAPIA looks for the complete album first.
- A new option, on by default, makes NAPIA prefer the studio version and avoid live, acoustic or demo versions. It also searches without the "feat.", which almost never shows up on Soulseek.
- The first time, NAPIA creates a Soulseek account for you. If you already have one, you enter it in two boxes.
- If Soulseek doesn't answer, NAPIA and PAILA tell you instead of waiting.
- The Feedback button was removed; it was for testing.

## 1.0.3 · 05/12/2026: the window no longer freezes while analyzing

- With big collections, PAILA recounted the whole state of your music with every analyzed track and the window froze. Now it recounts every half minute while it works on its own, and right away when you do something.
- If the folder the Inbox watched was your music folder (or contained it), PAILA checked all your tracks as if they were new, over and over. Now it doesn't watch it and asks you to pick the folder where you download new tracks.
- PAILA starts scanning and analyzing once you can see your music. On battery, it waits until you plug in or tap Scan.
- Search doesn't need accents: "sera" finds "Será" and "babasonicos" finds "Babasónicos".
- When you listen to a comparison (in the Inbox, Replace, Duplicates and other screens), the track that was playing pauses. In the Inbox, double-clicking a row opens the comparison.
- The Feedback button is always at the top and sends your opinion by email or GitHub without losing the text.
- In NAPIA, when a list finishes, the highlighted button is "See in PAILA".

## 1.0.2 · 20/11/2026: undoing Organize, and help for the Mac

- If a folder already existed with different capital letters ("La Esquina del Infinito" and "La esquina del infinito"), undoing Organize after closing PAILA left some tracks out of place. Now they all go back.
- If the folder already exists with different capitals, Organize puts the tracks in that one and doesn't move them just to change capitals.
- When MusicBrainz asks to slow down, Organize goes on with what it has and looks up the rest later. Before, it showed an error and didn't build the list.
- On Windows, undoing a folder's cover sometimes didn't bring back the previous one. That no longer happens.
- PAILA checks for a new version when it opens. If there's no internet at that moment, it tries again half an hour later, up to two times.
- PAILA's page says which file to download for your Mac and how to open it the first time.

## 1.0.1 · 16/11/2026: easier download

- Each version's page has the direct links to the installer, the portable version and the Mac version at the top.
- This version also serves to check that PAILA updates itself: if you have 1.0.0, it offers you this one in Settings → Updates.

## 1.0.0 · 13/11/2026: the first public version

- PAILA is public and open source (AGPL-3.0 license). You download it from github.com/epitelio-ar/PAILA, and anyone can see how it's made.
- When a new version comes out, PAILA tells you and updates itself. What changed in each one is in Settings → Updates.
- Every version comes with its fingerprint (SHA256), which lets you check that the installer you downloaded is the original and nobody touched it.
- NAPIA comes in the installer and is optional: a box ticked by default that you can untick. PAILA works fully without NAPIA.
- It includes everything from 0.5.36.
- It isn't officially signed yet, so Windows shows "Windows protected your PC" the first time. Click "More info" and then "Run anyway". Signing gets requested now that PAILA is public.

## 0.5.36 · 13/11/2026: new tabs, Organize and Sound

- The tabs are Home, Your music, Organize, Sound, Take along and DJ. The DJ tools have their own tab, and Take along brings together the USB stick and the phone.
- Organize works out what can be fixed safely (identical repeats, names and folders), shows it all together and applies it with a single button. What you untick stays in sight, and you decide the doubtful ones right there, in "For you to decide".
- Folders are built with blocks. There are three layouts to choose from (by album, by artist or by genre), with two of your tracks as examples, or you can build your own. PAILA suggests the layout your folders already have. Files have no number in their name: the order comes from the track number that music programs read.
- Fill in from the internet is done once: you give the OK and PAILA fills in official names, albums, years and covers. The doubtful ones went down from 472 tracks to 8. A track can have several genres; lists show the main one and the details show all of them.
- Applying removes the folders left empty, and undoing brings them back, with each file's original date. Undoing something old also undoes what came after it, in order.
- Sound gathers on one screen what sounds bad or is missing, with NAPIA on top. What can be improved goes from the worst sound to the best, and better copies are suggested there and in the top bar.
- NAPIA downloads a whole album: you type the artist and the album, and if there are several editions (original, remastered, deluxe) it shows them with year and number of tracks so you choose. When it finishes downloading, it stays minimized.
- PAILA scans your folders when it opens, and there's a small button to do it by hand.
- Tools (Statistics, Space, ZIP and RAR) are grouped and closed, Tracklist is only in DJ, every technical term has its ⓘ and "Rajatabla" is called "Strict".
- An Opus file with an .mp3 extension is marked as incompatible, and a genre folder is no longer taken for an album.

## 0.5.35 · 01/11/2026: Organize no longer leaves tracks half moved

- Organize left tracks half moved: if a new track was going to the place of one that was in the trash (it happens when you replace tracks with what NAPIA brings), it moved it but didn't record it. Now what's in the trash no longer holds its old place. The 11 tracks left that way get recorded when you open this version, and if something can't be recorded, the file goes back where it was.
- The Organize preview works itself out and separates the tracks that change folder from the ones that only get a new name. You can untick "Also rename the files": each track goes to its folder with its name, and Rekordbox loses fewer tracks. The rule with codes is under "Customize".
- The top bar shows one thing at a time: what's ready to apply, the progress and then "Done", with Undo. There are no more little notices to close. What you propose or apply leaves the list it came from.
- Notices show up at the bottom right and don't cover Apply.
- Fill in from the internet has three folded parts: official names, genres, and album and year. Each says where it stands, and the pending one is open. If you fix a name, it's searched again with the new name.
- Organize warns you if there are changes not applied yet, so you don't organize twice.
- At the bottom left, History, Trash and Settings have their names (the gear looked like brightness). Your disks show up in rows with their name and drive letter. Clicking one tells you which one it is and how much space it has left, and lets you open it or eject it safely.
- In Analysis, the bar follows the pass that's running (for example, the precise one) and no longer sits at 100%.

## 0.5.34 · 01/11/2026: NAPIA retries sooner, and more things respond to a click

- NAPIA downloads each list 25 tracks at a time. If a track arrives bogus, it looks for it from another user when that batch ends, not at the end of the list. With a long list, it used to wait for hours.
- While a track downloads, NAPIA already listens to a piece of it. If it sounds bogus (an inflated MP3 or a FLAC that's really an MP3 inside) and it's the only thing left downloading, it cuts it and tries another user. If other tracks are downloading, it lets it finish and decides with the whole file.
- More things respond to a click. In the queue, the playing track opens its details. In Now playing, the cover and the title open the details, and the artist and the album take you to the library with those tracks. In Analysis, each grade (A, B… F) shows its tracks. In the track details, the title plays the track. In Separate vocals, clicking a row plays it.
- In Now playing, the bar at the bottom no longer repeats the controls and the timeline, and clicking it doesn't take you out of the screen. Now playing no longer covers the tabs.
- In NAPIA, every row has its button: "See yours", "Search another way" (just that track) or "See in PAILA".
- Organize no longer says "you changed 1,091 tracks": it says how many are out of their folder and how many would only get a new name (for example, because Fill in from the internet added the track number).

## 0.5.33 · 01/11/2026: NAPIA compares by sound and picks up on its own

- If new tracks come in after you did a step, or you change names after organizing, that step gets a yellow ! on its tab and its part, saying what changed. If you undo Organize, it gets unticked.
- NAPIA compares what it downloads by its sound. If it comes to replace one of your tracks, it has to be the same audio; if it's a live version, a remix or another track, it discards it and tries another source. For tracks you don't have, it asks AcoustID whether it really is that track.
- If NAPIA closes while downloading (by hand, when installing a new version or because the computer shut down), it picks up where it left off when you open it, without repeating what was already downloaded. If you had stopped it with Stop, it doesn't start on its own.

## 0.5.32 · 01/11/2026: tabs in order

- At the top, PAILA is organized in tabs that go from left to right in the order that works best: Get to know, Clean up, Names and info, Organize, Improve the sound and Use. First comes Your music, with your tracks and playlists.
- The left bar shows the parts of the tab you're in, numbered. For example, in Names and info: 1 Fill in from the internet, 2 Fix names, 3 Albums and covers.
- Each tab shows a tick when it's done, and tapping it takes you back to the last part you opened. The welcome tour explains the tabs.

## 0.5.31 · 01/11/2026: PAILA and NAPIA connected

- PAILA's top bar shows "NAPIA downloading «list»" with its progress. Tapping it brings up NAPIA.
- When NAPIA finishes a list, PAILA tells you how many it got and how many couldn't be found. Those are marked in "Missing or sounds bad" as "Not on Soulseek".
- If you change where NAPIA saves, the Inbox starts watching the new folder (if NAPIA had set it). If it saves inside your Music, it isn't needed.
- From a track's details, or with several tracks selected, you can look for a better copy with NAPIA.
- In NAPIA, "See yours" opens PAILA on your copy of the track that's going to be replaced, so you can listen and compare.

## 0.5.30 · 01/11/2026: what the second test with a person asked for

- The time left in Fill in from the internet (and in everything that takes a while) no longer shoots up ("2 h left" when it was minutes). Part of the progress was lost when working it out.
- If you tap a track in "up next", the track panel switches to it (if it was showing the one playing).
- Apply, in Pending changes, is green so it stands out from the other buttons, which are yellow.

## 0.5.29 · 01/11/2026: choose what to download, and a space warning in NAPIA

- In Missing or sounds bad you choose what to send to NAPIA: "Improve what I have" (tracks you have that sound bad), "What I'm missing" (what's missing from your albums and from lists you brought in) or "Everything". Each part reaches NAPIA as a separate list.
- In NAPIA, the button to stop a download is big and red ("⏹ Stop"). What was downloaded stays, and anything half-done resumes next time.
- Before starting, NAPIA warns if the batch might not fit on the drive of the chosen folder and suggests choosing another one, for example on an external drive.

## 0.5.28 · 01/11/2026: what the first test with people asked for, second batch

- In Fix names, above the levels (Neat, Strict, Official) it says that choosing one changes no file: changes are only suggested when you tap Propose.
- In Fill in from the internet, each counter says what it searches for ("name searches" or "genre searches").

## 0.5.27 · 31/10/2026: separating with the external disk unplugged

- Separate vocals and separate into 4 save the result in the track's own music folder. Before, it always went to the first folder, and with that disk unplugged nothing could be separated.
- If the disk is disconnected or the track is missing, it tells you when you tap "Separate" instead of failing silently.

## 0.5.26 · 31/10/2026: separate into 4 parts

- In Separate vocals you can choose 4 parts: vocals, drums, bass and instrumental (guitars, keys, synths and everything else). The model (HT-Demucs v4, from Meta) is optional and downloaded only once: 166 MB if you already had Separate vocals. Each track takes about as long as it lasts.
- The Maximum quality option uses four specialist models (1.26 GB). Vocals and drums come out a bit cleaner, but it takes about five and a half times the length of the track.
- What you split into 4 goes to "Stems (PAILA)", next to "Acapellas e instrumentales (PAILA)". The original track is not touched and it can be undone.

## 0.5.25 · 31/10/2026: fixes from the first test with people

- Changing the language no longer sends you to Home: the window reloads and goes back to Settings.
- When switching between bit perfect and the Windows output, the bar at the bottom sometimes lost the track that was playing. That no longer happens.
- If you switch between Studio and Comic in PAILA with NAPIA open, NAPIA follows in a couple of seconds.
- The analysis pause says why ("Paused while the vocals are separated") and which pass it was on. It continues on its own when that finishes.
- In Bring a list, "Confirm the likely ones" comes before "Create", and can also be used afterwards.

## 0.5.24 · 31/10/2026: first steps in order and a clearer Undo

- First steps follow this order: Listen → Duplicates → Fill in from the internet → Fix names → Albums and covers → Organize folders. Repeats are removed before looking things up online, what the internet brings is reviewed in Fix names, and Organize comes last, when names no longer change.
- Fix names counts as done when you propose changes there, and it has "Done" (tracks with no data at all can't be fixed on that screen and kept it unticked).
- While there are pending changes, the top bar no longer shows "Undo the last thing" next to "Discard", because they got mixed up. The last thing can still be undone from History.
- Tracks with no artist and names like "Track 01" or "AudioTrack 08" aren't sent to NAPIA. Fix their name first.
- Inside a test with people you can't add a folder or pick an Inbox outside the test, so your real music isn't touched.

## 0.5.23 · 31/10/2026: what NAPIA downloads reaches your music

- When you tap "Download with NAPIA" and the Inbox isn't watching any folder yet, it starts watching NAPIA's and tells you. That way what it downloads shows up in the Inbox, ready to move into your Music (before, it stayed in NAPIA's folder).
- In Bring a list, the "Download what is missing with NAPIA" button sends only what's missing or low quality from that list, not everything in "Missing or low quality".

## 0.5.22 · 31/10/2026: "Missing or low quality"

- The "Wantlist" is now called Missing or low quality: the tracks you don't have and the ones you have in poor quality. It works the same as before.
- When opened from a test with people, NAPIA keeps everything inside the test folder and uses that PAILA's Inbox, never yours.

## 0.5.21 · 31/10/2026: faster internet lookups and a corrected time left

- If a track was already recognized by how it sounds, Fill in from the internet doesn't ask MusicBrainz again, which is the slowest service. In the 28/10 test that was almost half the lookups.
- If you start two lookups that use the same service (for example names and genres), the second one shows "Queued" and starts by itself when the first one ends, instead of failing. You can cancel it while it waits.
- At the end, "Found" says how many tracks have something to review. Before, it added up every lookup in every source ("1,429 found" with 300 tracks).
- The time left is worked out from the pace of the last few minutes, not the average since the start. At the start it says "calculating…" instead of giving a figure like "24 h 55 min".
- Clicking the track in the bottom bar opens Listening. MusicBrainz and Deezer say "no key needed", and the job in progress switches language when you change the language.

## 0.5.20 · 30/10/2026: security fix

- PAILA and NAPIA move to Electron 43.8.4, the program they run on, which closes a flaw when receiving compressed data from the internet. Nothing else changes.

## 0.5.19 · 27/10/2026: a faster Wantlist and a keyboard-friendly sidebar

- The Wantlist opens right away even with a lot of music (names are cleaned in the background). The explanation moves to an ⓘ and more tracks show without scrolling.
- In the sidebar, Tab to get in, ↑↓ to move and Enter to open. Reaching a tool with the keyboard goes from 61–76 keys to 13–28.
- When copying music to a phone, the "Copy tracks" button always stays at the bottom and says what is still missing.
- Inbox reasons show in the language you choose.

## 0.5.18 · 27/10/2026: keyboard and small screens

- Ctrl+K lets you type every letter, and Enter goes to the screen instead of changing a setting.
- Escape closes windows, the focus is visible and each main button is a few keys away. Rows open with Enter.
- On small screens, the top and bottom take less room and the player shrinks in short windows. "Library" starts folded so more tools are in sight.
- With a lot of music, the Wantlist no longer freezes the app.
- Fill in from the internet goes from 191 to 74 words, and History no longer repeats "Undo" on every row.

## 0.5.17 · 27/10/2026: tools higher up and a playlists screen

- In the sidebar, the tools come before the playlists. At the bottom, History, Trash, Settings and the drive sit in one row of icons; Comic/Sober and the DJ switch move to Settings.
- The sidebar shows a few playlists (pinned or recent) and "See all" opens a screen with their covers to search, sort, pin, merge or delete. When dragging tracks, the sidebar shows them all.
- While First steps are pending, Home has a single button, and "wax" is explained.
- In DJ programs, Export comes first. In the Wantlist, "Download with NAPIA" and "Export" are at the top.
- A file open in another program no longer shows an error code. If the internet drops during a search, those tracks are searched again.
- Test mode, so someone new can try PAILA with sample music.

## 0.5.16 · 27/10/2026: First steps and a single bar on top

- On Home, First steps shows the path to tidy your music, ticks itself off and goes away when you're done. If you skip a step, the screen tells you what is best done first.
- There's a single bar on top with notices, pending changes and undo.
- Each screen says in one line what it does, and the long version lives in "How it works". When a search finishes, it tells you what's next.
- Whatever moves files waits for whatever is reading them and says so. Trimming silences goes before tags, and replacing a track drops what was calculated with the old audio.
- Nothing changes what you picked by hand without asking. Next comes how the author released it, and only then the automatic rules.
- What couldn't be applied is shown apart, with the reason.

## 0.5.15 · 27/10/2026: fixes after using it for real

- The confirm button is no longer hidden on long lists, top notices have a limit and changes that can't be applied can be discarded.
- The dot texture stays only in the background, "Note" becomes "Feedback" (with "Send to PAILA" in advanced mode), the Booth button leaves the top bar and covers live in one place.
- In Fill in from the internet, what it finds can be accepted all at once or by group.
- Merging or deleting playlists no longer loses what the playlist is missing. You delete with right-click or Del. Bringing in the same list again offers "Update" instead of making "(2)". The "Both" button lets you keep your version and request the list's one.
- When matching, the album name is no longer taken as the title, and covers are offered as another version. Artists with "/" are saved correctly.
- Replacing with another version deletes the old beat grid so it gets recalculated.
- In NAPIA, "Skip what you already have" no longer skips what you have in poor quality or other versions. NAPIA prefers the track over the acapella, has "Search another way" at hand and cleans up leftovers from cut downloads.

## 0.5.14 · 24/10/2026: NAPIA doesn't stall on a slow source

- If a track needs more than 5 minutes at its current pace, NAPIA lets it go on while other things are downloading. When it's the only thing left, it cuts it and tries another user. You see it as "Slow" and "trying the 2nd source".
- If there are only slow sources, it ends as "couldn't" and you can use "Search another way".

## 0.5.13 · 24/10/2026: NAPIA takes notes and follows the download

- NAPIA also has "Note" (or Ctrl+Shift+N). Notes go together with PAILA's, in Settings → Usage notes.
- The download list follows what is happening (downloading, checking, waiting). If you scroll up to look at something it doesn't drag you, and it comes back with "Follow what's happening".

## 0.5.12 · 24/10/2026: get what a playlist needs

- In the Wanted list, "Only from this playlist" shows what a playlist is missing and its poor-quality tracks, without the rest of your music. Export and "Download with NAPIA" send only that.
- The playlist made by Bring in a list shows up right away: if the playlists group was folded it opens, and the request has a "See the playlist" button.

## 0.5.11 · 24/10/2026: beat grids that don't freeze and warnings for Rekordbox

- Beat grids are calculated separately, so the window responds meanwhile. Very long tracks (mixes, sets) go last, Sets are left out by default and there is a "Skip this one" button. While a batch runs, the screen shows only that batch.
- If Organize or Fix names is going to move tracks you brought from Rekordbox, the preview warns you that Rekordbox will lose them until you import again.
- Organize no longer takes Windows Media Player thumbnails (AlbumArt…jpg) as if they were covers.
- Opening PAILA when it's already open brings the window to the front.
- With the "Note" button (or Ctrl+Shift+N) you write in one line something that felt odd, and PAILA saves which screen you were on and a screenshot. It stays on your computer, in Settings → Usage notes.

## 0.5.10 · 24/10/2026: writing WMA and troublesome MP3 files

- WMA files can be written: names, details and even volume, without re-encoding, so the sound stays identical. Windows and players read them, and it can be undone like everything else.
- MP3s with a badly closed tag or leftovers from another program before the audio can now be written.
- The "DJ software" help no longer says Rekordbox always updates: a track PAILA moved or renamed comes in as new, with its beat grid, cues and stars.

## 0.5.9 · 24/10/2026: fixes from sorting a real library

- If the folder has a larger image, PAILA only uses it if it's the same cover the tracks already have (before it could pick another edition, like the instrumental one). A "Various Artists" compilation with a common name ("Reggaeton Classics") no longer takes the cover of another album with the same name.
- In Duplicates, the copy that stays gets the stars and play count of the one going to the trash. Restoring puts everything back.
- Remove empty folders also removes the ones Windows marked as "read-only", and undo leaves them as they were.
- Videos with an audio name (WebM) and WMA files show up from the start as "can't be written", instead of failing when applying.
- In Covers, after proposing, it no longer offers to propose the same thing again.

## 0.5.8 · 24/10/2026: lyrics and empty folders

- When organizing, a lyrics file (.lrc) with the same name as a track moves with it and takes its new name, so your player still finds it. Undo brings it back.
- In Space, PAILA shows the folders left empty (for example, after organizing) and removes them after asking. It goes into the History and can be undone. It never touches sample packs, Ableton projects or the Rekordbox USB folder.
- Separate vocals warns only for D or F tracks, which separate slightly worse (measured). An MP3 of 192 or more separates as well as a FLAC, so it doesn't warn.

## 0.5.7 · 24/10/2026: bands with a comma

- Organize no longer splits the name of a band that has a comma: "Earth, Wind & Fire", "Lipps, Inc" or "Tyler, The Creator" get their own folder. A list of artists ("Charly García, Pedro Aznar") is still split as before.

## 0.5.6 · 24/10/2026: separate the vocals

- Separate vocals, in DJ and production, pulls the acapella and the instrumental out of a track with a free model downloaded separately (once, ~107 MB). They become new files, with the original's tags and cover, in their own folder; the original is not touched. If the track is low quality, it warns you and offers to look for a better one. Undo from the History.
- "Undo the last thing" says what it undoes and when ("Sent 1,039 tracks to the trash · today at 11:28").
- NAPIA and the Inbox use the same rule to decide whether a new copy is better than yours: a better grade, or the same grade with more real quality, no dropouts, no more clipping and the same length.
- Official names no longer gets stuck if MusicBrainz didn't answer some search (when it asks to slow down).

## 0.5.5 · 24/10/2026: Health check and NAPIA's firewall

- In Settings, Health check checks that everything works (ffmpeg, permission to write to your folders, space on the drive, keys for the internet services and the database) and tells you how to fix whatever fails. If something fails while you use PAILA, it warns you on its own.
- NAPIA notices if you never answered the Windows firewall prompt, if you said no, or if you allowed it for the other kind of network (for example, only "Public" when your wifi is "Private"). It fixes it with a button that asks for Windows' permission once.
- When replacing one of your tracks, NAPIA only accepts the new one if it's clearly better than your copy. If no better one turns up, it tells you.
- PAILA re-reads the quality of all your music in the background to find small dropouts (a few hundredths of a second) that weren't visible before. If it's interrupted, it picks up again.
- In Organize, a website in place of the artist no longer makes a folder, the Windows Media Player "Unknown album" with a date no longer counts as an album, collaborations from a compilation go with the first artist, and a title that carried ".mp3" loses it.
- G + letter shortcuts use the same letters in Spanish and English.

## 0.5.4 · 24/10/2026: light backups and reviewed rules

- Before changing a file, PAILA keeps only what is about to change (a few KB per track), not the whole file: a batch of covers and volume went from 45 GB to about 70 MB. It writes to a copy, checks it and only then replaces; undo leaves every file identical. "Delete backups" sends them to the trash, which shows how much space it takes.
- The rules PAILA uses to decide on its own were reviewed one by one on a real library:
  - Duplicates: it keeps the copy that doesn't clip and the one without dropouts. With the same grade, MP3 beats WMA. To break a tie it looks at the sound, not at which site it came from.
  - Names: it respects your capitals and accents, fixes only broken tags (a track number stuck to the artist, "Various Artists" with the artist in the title, an email as the artist) and uses the artist's name as it is published today.
  - Folders: the artist's official name with its capitals (ABBA, YSY A), a duo in a single folder, one-off collaborations with the first artist and stray compilation tracks with each artist.
  - Covers: among several albums with the same name, it picks the one with your tracks and your year.
  - BPM and key: Fix names removes from the tag the values that are surely wrong (a BPM of 900, or the same BPM copied to a whole album). It doesn't write new values.
  - Quality: "Damaged" counts only real glitches (a word in the lyrics could trigger it before) and the details say where the dropouts are ("3 dropouts of 26 ms: 0:39, 0:49, 1:29").
- "To do", on Home, gathers what's pending with a button for each thing and says how much space you can free up.
- If a track arrives fake (an inflated MP3 or a fake FLAC), NAPIA moves it to "descartados" and looks for another source. "Whatever is there" tries the best first.
- You can export to Engine DJ (Denon and other gear). Bring in a list is more accurate, icons are sharper and screens look right at 125 % and 150 %.
- In English, the quality grade and its reasons also change language.

## 0.5.3 · 23/10/2026: a backup before every change

- Before touching tags, covers, volume or comments, PAILA copies the files it is about to change and checks the copy. If there is no room, it doesn't start. The preview tells you how much space it takes and where it goes, and the History shows where it ended up. Backups are only deleted by hand, in Settings → Backups.
- Everything that touches files uses the same confirmation, the same checks before starting (the drive is there, there is room, nothing lands inside a sample pack) and the same log in case the power goes out. Copying to a USB stick, a phone or other programs also shows up in the History.
- Undoing a genre or artist with several values ("Rap; Hip Hop") works in every MP3.
- With huge libraries, Fix names opens in seconds, and Duplicates and Analysis are faster.
- The installer no longer says NAPIA needs sockseek installed separately: it comes included.

## 0.5.2 · 23/10/2026: security fix

- Electron, the program PAILA runs on, was updated. The new version stops trusting some internet certificates that had been compromised. Nothing changes for you.

## 0.5.1 · 23/10/2026: trim silences and PAILA for Mac

- From the Problem center, PAILA trims the silence at the start or end of tracks that take long to start or go quiet, without losing quality and with the tags untouched. It goes through Pending changes, you can listen before and after, and you can undo it from the History. Sample packs are not touched.
- PAILA and NAPIA now build for Mac with Apple chips and Intel (in testing), and on a Mac the shortcuts say Cmd instead of Ctrl. It still needs testing on a real Mac.
- If the drive gets unplugged in the middle of something and comes back while PAILA is open, it sorts itself out without reopening.
- Replace no longer fails when the new track's extension has a different capital letter (".Mp3").

## 0.5.0 · 23/10/2026: English, other DJ programs and bit perfect sound

- PAILA and NAPIA are in English: pick the language in Settings → Display. What PAILA writes into your files doesn't change with the language.
- "Export everything" saves your playlists, history, analysis and settings in one file, and "Bring from another computer" opens it on another PC even if your music is somewhere else. No need to analyze again.
- Quality was compared against Fakin' The Funk on 200 tracks, and PAILA spots small MP3s blown up to 320 better. Lossless files that cut off exactly where a very good MP3 does stay at B, with the label "May come from an MP3", a filter and a button to look for the original.
- "Projects" is now "Unreleased": demos, promos and tracks you got before they came out. You can play them and send them to Rekordbox, but PAILA doesn't look up their names online or reorganize them.
- Duplicates finds cases it used to miss: the same very percussive techno track in lower quality, versions that share a short piece, and very short tracks.
- You can export to Traktor, Serato and VirtualDJ, as well as Rekordbox: your playlists with beat grids, cues and BPM. Tested in Serato and VirtualDJ.
- "Bit perfect" sound (off by default): the track reaches your sound card or gear exactly as recorded, without Windows touching it, the way Ableton takes over the sound card. While it's on, other programs don't play through that device.
- You can open RAR and ZIP files inside your library to see what's in them, listen to them, analyze them and extract the tracks, with undo. If you already extracted everything, PAILA offers to send the archive to the trash.
- Genres from the internet (Discogs and Last.fm), with the names you already use in your library. The fine-grained style or the broad genre is a click away. Just one per track.
- Style by sound (separate, optional download) suggests a style when PAILA is very sure. With "Your energy" you mark a few tracks and the 1-to-10 energy adjusts to your ear.
- The Inbox checkbox is called "Replace only when there's no doubt".
- It opens faster (1.25 s), and the sidebar titles no longer shift when you scroll a little.

## 0.4.0 · 22/10/2026: set tracklists and Rekordbox playlists

- PAILA listens to a DJ set, a mix or a live show and tells you which tracks from your library play and at what minute, even if they're sped up or slowed down. It comes out as a list, in the tags or as cues, with a preview.
- You drop your rekordbox.xml and your Rekordbox playlists show up in PAILA. What you don't have goes to the Wantlist.
- PAILA reads a CDJ USB stick made by Rekordbox: you see what's on it and recover its playlists, beat grids and cues. It only reads; it writes nothing to the stick.
- Your library table exports to Excel with the columns you're looking at.
- Saved views: you save a table filter and sort order with a name and come back to it with one click from the sidebar.
- PAILA warns you about tracks with a lot of silence at the start or end.
- Beat grids for live tracks played very loosely are steadier, and the time it's going to take is estimated correctly.

## 0.3.0 · 22/10/2026: a single mode and NAPIA in batches

- It no longer asks "what do you use your music for?". At the bottom of the sidebar there's a switch, DJ and production tools, that adds BPM and key, the For DJs section and the Booth button. If PAILA sees that you DJ, it offers it to you once.
- Comic is the default, and Studio is a click away in the sidebar.
- Folders → Playlists is for everyone, in "Bring in and take out".
- NAPIA downloads in batches: you queue several lists and it downloads them one after another, each in its own folder.
- NAPIA has a history: what you downloaded, when, what arrived and what didn't, with a button to see it in PAILA's Inbox.
- NAPIA searches differently for what it didn't find (leaving out the "feat." or "remaster", or the original version) and tells you what changed before searching.
- In the Inbox, "Replace only the safe ones" (off by default) replaces on its own only when it's the same audio with no doubt at all, and the whole day can be undone at once.
- Advanced mode (off by default, in Settings): shows what PAILA knows about a track, the analysis queue and the log of what it did.

## 0.2.0 · 22/10/2026: quality grades and even volume

- In Settings you see which version you have and what it brought.
- PAILA decides each track's grade on its own, with clues (whether it came from YouTube, from a store, the year), without asking you to look at graphs.
- Even volume: if another program had already adjusted it well, that's respected; if not, it's corrected for the whole album, so it doesn't jump between tracks.
- When PAILA writes a track's name or artist, the rest of its data stays the same, and undo puts it back exactly.
- In Playlists, "Merge" joins two into one and "Clean up" removes repeats, keeping the best version. With a preview, and it can be undone.
- NAPIA skips what you already have in PAILA, and understands that a "feat." or a remaster is the same track.
- Rekordbox beat grids follow the track even when the tempo drifts (live rock, bands without a click track). When the track isn't steady, the BPM is shown as a range (117–120).
- Comic mode: a more hand-drawn style. You choose it the first time, in Settings or with Ctrl+K, and NAPIA copies it.
- The ear on Home fills up with wax depending on how much low-quality music you have (5 steps).
- Duplicates, Inbox, History and other screens show one row per track. The sidebar was reordered, and Even volume has its own place.
- If you close the window in the middle of Organize, it asks first. The trash, Space and the Inbox no longer freeze the window, and some healthy FLACs no longer show up as "damaged".

## 0.1.0 · 22/10/2026: the first one with an installer

- The first version with an installer: PAILA and NAPIA on your computer, with shortcuts on the desktop.
- It lets you see the real quality of your music, fix names and tags, organize folders, find duplicates, free up space, make playlists, take your music to your phone, see BPM and key, and move to Rekordbox. All with a preview, its own trash and undo.
