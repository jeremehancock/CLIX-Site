/* The pretend CLIX terminal in the hero.
   It copies what the real CLIX shows: the fzf menus (arrow keys move, Enter
   picks, Esc goes back, typing narrows the list), the startup messages, mpv's
   own output when something plays (with the video in a separate mpv window),
   the download prompt and progress bar, and the help pager. The library is
   made up. When it scrolls into view it plays a short demo by itself, unless
   the visitor has already clicked or pressed a key; any click or key press
   stops the demo for good. */
(function () {
    'use strict';

    var screenEl = document.getElementById('termScreen');
    if (!screenEl) return;
    var termEl = screenEl.closest('.term');
    var hintEl = document.getElementById('termHint');
    var liveEl = document.getElementById('termLive');

    var VERSION = '1.5.1';
    var ROWS = 15; // lines that fit on the pretend screen
    var SEP = '----------';
    var SHELL = '~/CLIX $ ';

    /* ── The made-up library ─────────────────────────────────────── */
    var servers = ['Living Room', 'Grandpa’s Server (shared with you)'];
    var serverName = servers[0];

    var movies = ['Clockwork Garden (2022)', 'The Last Matinee (2023)', 'Midnight Diner Club (2017)',
        'Northbound (2016)', 'Paper Lanterns (2021)', 'A Quiet Harbor (2018)', 'Static (2020)',
        'The Long Weekend (2019)', 'Velvet Orbit (2024)'];

    var shows = {
        'Backyard Astronomers': { 'Season 1': ['The Moon Up Close', 'Saturn’s Rings', 'Meteor Night',
            'A Comet Comes Home'] },
        'Copper Creek': { 'Season 1': ['Gold Fever', 'The Assay Office', 'Flood Season'],
            'Season 2': ['New Claims', 'The Mule Train', 'Winter Camp'] },
        'Grandma’s Garage': { 'Season 1': ['The Rusty Pickup', 'Carburetor Blues', 'Paint Day'] },
        'Harbor Lights': {
            'Season 1': ['Arrival', 'Nets and Knots', 'Salt Air', 'The Regatta'],
            'Season 2': ['Low Tide', 'The Lighthouse Keeper', 'Storm Warning (Part 1)',
                'Storm Warning (Part 2)', 'Fog Bank', 'Homecoming']
        },
        'The Night Shift Bakery': { 'Season 1': ['Sourdough Starter', 'The Wedding Cake',
            'Power Cut', 'Croissant Wars'] },
        'Signal Lost': { 'Season 1': ['Pilot', 'Dead Air', 'Frequency', 'Off the Grid', 'Echo'] }
    };

    var music = {
        'Lo-Fi Lanterns': { 'Rainy Window': ['Kettle On', 'Streetlights', 'Window Seat', 'Last Bus'] },
        'Marigold Avenue': { 'Porch Songs': ['Screen Door', 'June Bugs', 'Sweet Tea'],
            'Night Drive': ['Exit 42', 'Radio Static', 'Headlights'] },
        'The Velvet Static': { 'Tape Hiss': ['Rewind', 'Side B', 'Auto-Reverse', 'Chrome Tape'] }
    };

    function numbered(list) {
        return list.map(function (t, i) { return (i + 1) + '. ' + t; });
    }

    /* ── What is on screen ──────────────────────────────────────────
       `stack` holds the fzf menus, so Esc can go back. `text` is a plain
       terminal screen shown instead of a menu (the shell, startup messages,
       mpv, a download, the help pager); its `keys` decide what happens next. */
    var stack = [];
    var text = null;
    var timers = [];

    function later(fn, ms) {
        var t = setTimeout(fn, ms);
        timers.push(t);
        return t;
    }

    function clearTimers() {
        timers.forEach(clearTimeout);
        timers = [];
    }

    /* ── Menus (copied from clix.sh) ─────────────────────────────── */
    function mainMenu() {
        return {
            label: 'Search Menu',
            header: 'Server: ' + serverName + ' | Select Media Type',
            items: ['Movies', 'TV Shows', 'Music', 'Downloads', SEP, 'Switch Server', 'Sign Out',
                'Update', 'Help', SEP, 'Quit'],
            root: true,
            pick: function (item) {
                switch (item) {
                    case 'Movies': return movieList();
                    case 'TV Shows': return showList();
                    case 'Music': return artistList();
                    case 'Downloads': return downloadsMenu();
                    case 'Switch Server': return serverList();
                    case 'Sign Out': signOut(); return null;
                    case 'Update': update(); return null;
                    case 'Help': help(); return null;
                    case 'Quit': toShell([]); return null;
                }
                return null; // the ---------- lines do nothing, as in CLIX
            }
        };
    }

    function serverList() {
        return {
            label: 'Search Servers',
            header: 'Select your Plex server',
            items: servers.slice(),
            pick: function (item) {
                serverName = item.replace(' (shared with you)', '');
                showText({
                    lines: ['Finding the best way to reach ' + serverName + '...',
                        'Connected to ' + serverName + '.',
                        'Checking Plex server connection...',
                        'Successfully connected to Plex server: ' + serverName,
                        'Found 3 available libraries'],
                    keys: {}
                });
                later(function () { text = null; stack = []; pushMenu(mainMenu()); }, 2200);
                return null;
            }
        };
    }

    function downloadsMenu() {
        return {
            label: 'Search Downloads',
            header: 'Downloads Menu',
            items: ['Movies', 'TV Shows', 'Music'],
            pick: function (item) {
                var what = item === 'Movies' ? 'movies' : item === 'Music' ? 'music' : 'TV shows';
                return {
                    label: '',
                    header: 'No downloaded ' + what + ' found',
                    items: ['< Go back'],
                    pick: function () { goBack(); return null; }
                };
            }
        };
    }

    function movieList() {
        return {
            label: 'Search Movies',
            header: 'Select Movie',
            items: movies.slice(),
            pick: function (item) { return actions('movie', item, 'movies'); }
        };
    }

    function showList() {
        return {
            label: 'Search TV Shows',
            header: 'Select TV Show',
            items: Object.keys(shows),
            pick: function (show) {
                return {
                    label: 'Search Seasons',
                    header: 'TV Show: ' + show + '\nSelect Season',
                    items: Object.keys(shows[show]),
                    pick: function (season) {
                        return {
                            label: 'Search Episodes',
                            header: 'TV Show: ' + show + '\nSeason: ' + season + '\nSelect Episode',
                            items: numbered(shows[show][season]),
                            pick: function (ep) {
                                return actions('episode', show + ' - ' + season + ' - ' + ep, 'shows');
                            }
                        };
                    }
                };
            }
        };
    }

    function artistList() {
        return {
            label: 'Search Artists',
            header: 'Select Artist',
            items: Object.keys(music),
            pick: function (artist) {
                return {
                    label: 'Search Albums',
                    header: 'Artist: ' + artist + '\nSelect Album',
                    items: Object.keys(music[artist]),
                    pick: function (album) {
                        return {
                            label: 'Search Tracks',
                            header: 'Artist: ' + artist + '\nAlbum: ' + album + '\nSelect Track',
                            items: numbered(music[artist][album]),
                            pick: function (track) {
                                return actions('music', artist + ' - ' + album + ' - ' + track, 'music');
                            }
                        };
                    }
                };
            }
        };
    }

    function actions(type, title, folder) {
        return {
            label: 'Choose action',
            header: 'Select Action for: ' + title,
            items: ['Play from Plex', 'Download', 'Cancel'],
            pick: function (item) {
                if (item === 'Cancel') { goBack(); return null; }
                if (item === 'Download') { download(title, folder); return null; }
                play(type, title);
                return null;
            }
        };
    }

    /* ── Plain terminal screens ─────────────────────────────────── */
    function showText(screen) {
        text = screen;
        draw();
    }

    // After mpv, a download or Cancel, CLIX goes back to the list the item came from.
    function backToList() {
        clearTimers();
        text = null;
        stack.pop(); // the "Select Action" menu
        var s = current();
        s.query = '';
        s.active = 0;
        s.top = 0;
        draw();
    }

    function play(type, title) {
        var video = type !== 'music';
        var length = video ? (type === 'movie' ? 6312 : 2530) : 220;
        var at = 0;
        var lines = ['Playing ' + type + ': ' + title];
        if (video) {
            lines.push(' (+) Video --vid=1 (*) (h264 1920x1080 23.976 fps)');
            lines.push(' (+) Audio --aid=1 --alang=eng (*) (eac3 6ch 48000 Hz)');
            lines.push(' (+) Subs  --sid=1 --slang=eng (*) \'English\' (subrip)');
            lines.push('AO: [pipewire] 48000Hz 5.1(side) 6ch floatp');
            lines.push('VO: [gpu] 1920x1080 yuv420p');
        } else {
            lines.push(' (+) Audio --aid=1 (*) (flac 2ch 44100 Hz)');
            lines.push('AO: [pipewire] 44100Hz stereo 2ch s32');
        }
        var screen = {
            lines: lines,
            status: '',
            mpv: video ? { title: title, kind: type } : null,
            hint: [['q', 'quit mpv']],
            keys: { q: backToList, Escape: backToList }
        };
        function tick() {
            if (text !== screen) return;
            var pct = Math.floor(at * 100 / length);
            screen.status = (video ? 'AV: ' : 'A: ') + clock(at) + ' / ' + clock(length) + ' (' + pct + '%)' +
                (video ? ' A-V:  0.000 Cache: 24s/38MB' : '');
            screen.pct = at / length;
            screen.at = at;
            screen.length = length;
            draw();
            at += 1;
            later(tick, 1000);
        }
        showText(screen);
        tick();
    }

    function download(title, folder) {
        var file = title + '.mkv';
        var screen = {
            lines: [],
            ask: 'Do you want to proceed with the download? [y/N] ',
            hint: [['y', 'yes'], ['n', 'no']],
            keys: {
                y: function () { start(); },
                n: cancel,
                Enter: cancel,
                Escape: cancel
            }
        };
        function cancel() {
            screen.lines = [screen.ask + 'n', 'Download cancelled.'];
            screen.ask = null;
            screen.keys = {};
            screen.hint = [];
            draw();
            later(backToList, 1400);
        }
        function start() {
            screen.lines = [screen.ask + 'y', 'Downloading: ' + file,
                'Destination: /home/you/CLIX/downloads/' + folder + '/' + file];
            screen.ask = null;
            screen.keys = {};
            screen.hint = [];
            var pct = 0;
            (function grow() {
                if (text !== screen) return;
                pct = Math.min(100, pct + 4 + Math.random() * 7);
                screen.progress = pct;
                draw();
                if (pct < 100) { later(grow, 260); return; }
                screen.progress = 100;
                screen.lines.push('#'.repeat(40) + ' 100.0%');
                screen.progress = null;
                screen.lines.push('Download completed successfully!');
                screen.lines.push('Press Enter to continue...');
                screen.hint = [['Enter', 'continue']];
                screen.keys = { Enter: backToList, Escape: backToList };
                draw();
            })();
        }
        showText(screen);
    }

    function update() {
        showText({
            lines: ['Checking for updates...',
                'No updates available. You are running the latest version (v' + VERSION + ').',
                'Press Enter to continue...'],
            hint: [['Enter', 'continue']],
            keys: { Enter: closeText, Escape: closeText }
        });
    }

    function help() {
        showText({
            pager: true,
            lines: ['CLIX v' + VERSION + ' - Guide', '', 'OPTIONS:',
                '    -h          Show this help message',
                '    -v          Show version information',
                '    -u          Update to the latest version',
                '    -l          Sign in with Plex (again, or switch from a typed-in token)',
                '    -s          Switch to a different Plex server',
                '    -o          Sign out of Plex', '', 'NAVIGATION:',
                '    ↑/↓         Move up/down in menus',
                '    Enter       Select current item',
                '    ESC         Go back to previous menu'],
            hint: [['q', 'close help']],
            keys: { q: closeText, Escape: closeText }
        });
    }

    function signOut() {
        toShell(['Signed out of Plex. CLIX will ask you to sign in next time it starts.',
            'To fully remove CLIX\'s access, you can also remove it from your Authorized Devices:',
            '  https://app.plex.tv/desktop/#!/settings/devices/all']);
    }

    // CLIX runs the menu again afterwards, so it comes back fresh: no search, top item.
    function closeText() {
        clearTimers();
        text = null;
        var s = current();
        s.query = '';
        s.active = 0;
        s.top = 0;
        draw();
    }

    // Back at the shell prompt, as after Quit or Sign Out. Enter runs CLIX again.
    function toShell(lines) {
        clearTimers();
        stack = [];
        showText({
            lines: lines,
            shell: './clix.sh',
            hint: [['Enter', 'run ./clix.sh again']],
            keys: { Enter: boot }
        });
    }

    // What CLIX prints when it starts, then the main menu.
    function boot() {
        clearTimers();
        stack = [];
        var screen = { lines: [SHELL + './clix.sh', 'Checking Plex server connection...'], hint: [], keys: {},
            startup: !demo.done };
        showText(screen);
        later(function () {
            screen.lines.push('Successfully connected to Plex server: ' + serverName);
            screen.lines.push('Found 3 available libraries');
            draw();
        }, 900);
        later(function () {
            showText({
                lines: [rule(),
                    'CLIX v' + VERSION,
                    'Tip: Press ESC to go back to previous menu, or select Help for more info',
                    rule()],
                hint: [], keys: {}, startup: !demo.done
            });
        }, 2600);
        later(function () { text = null; pushMenu(mainMenu()); }, 4600);
    }

    /* ── Fuzzy search, like fzf ──────────────────────────────────────
       An item matches when the typed letters appear in it in order (not
       necessarily side by side), ignoring case. Returns the matched spots. */
    function fuzzy(str, query) {
        if (!query) return [];
        var hits = [];
        var t = str.toLowerCase();
        var from = 0;
        for (var i = 0; i < query.length; i++) {
            var c = query[i].toLowerCase();
            if (c === ' ') continue;
            var at = t.indexOf(c, from);
            if (at === -1) return null;
            hits.push(at);
            from = at + 1;
        }
        return hits;
    }

    /* ── Drawing ─────────────────────────────────────────────────── */
    function node(tag, cls, content) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (content != null) n.textContent = content;
        return n;
    }

    function clock(s) {
        s = Math.floor(s);
        return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
    }

    function pad(n) { return (n < 10 ? '0' : '') + n; }

    // CLIX's dashed banner line, cut to the width of the pretend terminal
    // (the real one is 73 dashes, wider than this little window).
    function rule() {
        var probe = node('span', 'term__out', '----------');
        probe.style.cssText = 'position:absolute;visibility:hidden;padding:0';
        screenEl.appendChild(probe);
        var charWidth = probe.getBoundingClientRect().width / 10;
        probe.remove();
        var fits = Math.floor((screenEl.clientWidth - 28) / (charWidth || 8));
        return '-'.repeat(Math.max(10, Math.min(73, fits)));
    }

    function current() { return stack[stack.length - 1]; }

    function visibleItems(s) {
        var out = [];
        s.items.forEach(function (item) {
            var hits = fuzzy(item, s.query || '');
            if (hits) out.push({ text: item, hits: hits });
        });
        return out;
    }

    function setHint(pairs) {
        hintEl.replaceChildren();
        pairs.forEach(function (p) {
            var key = p[0];
            var b = node('button', 'term__key');
            b.type = 'button';
            b.appendChild(node('kbd', null, key === 'Escape' ? 'Esc' : key));
            b.appendChild(document.createTextNode(' ' + p[1]));
            if (key === 'type') {
                b = node('span', 'term__key term__key--type');
                b.appendChild(node('b', null, 'Type'));
                b.appendChild(document.createTextNode(' ' + p[1]));
            } else {
                b.addEventListener('click', function () {
                    userTookOver();
                    press(key === '↑' ? 'ArrowUp' : key === '↓' ? 'ArrowDown' : key);
                    screenEl.focus({ preventScroll: true });
                });
            }
            hintEl.appendChild(b);
        });
    }

    function draw() {
        screenEl.replaceChildren();
        screenEl.classList.toggle('is-mpv', !!(text && text.mpv));
        var old = termEl.querySelector('.mpv');
        if (old && !(text && text.mpv)) old.remove();

        if (text) { drawText(text); return; }

        var s = current();
        var prompt = node('div', 'term__prompt');
        prompt.appendChild(node('span', 'term__prompt-label', s.label ? s.label + ' > ' : '> '));
        prompt.appendChild(node('span', 'term__query', s.query || ''));
        prompt.appendChild(node('span', 'term__cursor'));
        screenEl.appendChild(prompt);

        var shown = visibleItems(s);
        if (s.active >= shown.length) s.active = Math.max(0, shown.length - 1);

        screenEl.appendChild(node('div', 'term__count', shown.length + '/' + s.items.length));
        var headerLines = s.header.split('\n');
        headerLines.forEach(function (h) { screenEl.appendChild(node('div', 'term__header', h)); });

        // Keep the chosen line on screen when the list is longer than the screen.
        var room = ROWS - 2 - headerLines.length;
        if (s.active < s.top) s.top = s.active;
        if (s.active >= s.top + room) s.top = s.active - room + 1;
        if (s.top > Math.max(0, shown.length - room)) s.top = Math.max(0, shown.length - room);

        var list = node('ul', 'term__list');
        shown.slice(s.top, s.top + room).forEach(function (item, i) {
            var index = s.top + i;
            var li = node('li', 'term__item');
            if (index === s.active) li.classList.add('is-active');
            var span = node('span');
            for (var c = 0; c < item.text.length; c++) {
                if (item.hits.indexOf(c) !== -1) span.appendChild(node('mark', null, item.text[c]));
                else span.appendChild(document.createTextNode(item.text[c]));
            }
            li.appendChild(span);
            li.addEventListener('click', function () {
                userTookOver();
                s.active = index;
                press('Enter');
                screenEl.focus({ preventScroll: true });
            });
            list.appendChild(li);
        });
        screenEl.appendChild(list);

        setHint([['↑', ''], ['↓', 'move'], ['Enter', 'pick'], ['Escape', 'back'], ['type', 'to search']]);
        var active = shown[s.active];
        liveEl.textContent = active ? active.text : 'No matches';
    }

    function drawText(t) {
        var box = node('div', 'term__text' + (t.pager ? ' is-pager' : ''));
        t.lines.forEach(function (l) { box.appendChild(node('div', 'term__out', l || ' ')); });
        if (t.status) box.appendChild(node('div', 'term__out', t.status));
        if (t.progress != null) {
            var filled = Math.round(t.progress * 40 / 100);
            box.appendChild(node('div', 'term__out',
                '#'.repeat(filled) + ' '.repeat(40 - filled) + ' ' + t.progress.toFixed(1) + '%'));
        }
        if (t.ask || t.shell != null) {
            var line = node('div', 'term__out');
            line.appendChild(document.createTextNode(t.ask || SHELL));
            if (t.shell != null) line.appendChild(node('span', 'term__typed', t.shell));
            line.appendChild(node('span', 'term__cursor'));
            box.appendChild(line);
        }
        if (t.pager) box.appendChild(node('div', 'term__pager', ':'));
        screenEl.appendChild(box);
        if (t.mpv) drawMpv(t);
        setHint(t.hint || []);
        liveEl.textContent = t.lines.join(' ');
    }

    // The separate window mpv opens to show the video.
    function drawMpv(t) {
        var win = termEl.querySelector('.mpv');
        if (!win) {
            win = node('div', 'mpv mpv--' + t.mpv.kind);
            win.setAttribute('aria-hidden', 'true');
            var bar = node('div', 'mpv__bar');
            bar.appendChild(node('span', 'mpv__title', t.mpv.title));
            bar.appendChild(node('span', 'mpv__close', '×'));
            win.appendChild(bar);
            var video = node('div', 'mpv__video');
            video.appendChild(node('div', 'mpv__scene'));
            var osc = node('div', 'mpv__osc');
            osc.appendChild(node('span', 'mpv__play', '❚❚'));
            osc.appendChild(node('span', 'mpv__time'));
            var seek = node('span', 'mpv__seek');
            seek.appendChild(node('span', 'mpv__fill'));
            osc.appendChild(seek);
            osc.appendChild(node('span', 'mpv__left'));
            video.appendChild(osc);
            win.appendChild(video);
            termEl.appendChild(win);
        }
        if (t.length) {
            win.querySelector('.mpv__time').textContent = clock(t.at);
            win.querySelector('.mpv__left').textContent = '-' + clock(t.length - t.at);
            win.querySelector('.mpv__fill').style.width = (t.pct * 100).toFixed(2) + '%';
        }
    }

    /* ── Keys ────────────────────────────────────────────────────── */
    function pushMenu(menu) {
        menu.active = 0;
        menu.query = '';
        menu.top = 0;
        stack.push(menu);
        draw();
    }

    function goBack() {
        // Like fzf, Esc leaves the list even when something has been typed.
        var s = current();
        if (s.root) { s.query = ''; s.active = 0; s.top = 0; draw(); return; } // main menu comes straight back
        s.query = '';
        stack.pop();
        // CLIX runs the previous list again, so it starts back at the top.
        var back = current();
        back.query = '';
        back.active = 0;
        back.top = 0;
        draw();
    }

    function press(key) {
        if (text) {
            var k = key.length === 1 ? key.toLowerCase() : key;
            if (text.keys && text.keys[k]) text.keys[k]();
            return;
        }
        var s = current();
        var shown = visibleItems(s);
        if (key === 'ArrowDown') { if (s.active < shown.length - 1) s.active++; draw(); }
        else if (key === 'ArrowUp') { if (s.active > 0) s.active--; draw(); }
        else if (key === 'Escape') goBack();
        else if (key === 'Backspace') {
            if (s.query) { s.query = s.query.slice(0, -1); s.active = 0; s.top = 0; draw(); }
        } else if (key === 'Enter') {
            var item = shown[s.active];
            if (!item) return;
            var next = s.pick(item.text);
            if (next) pushMenu(next);
        } else if (key.length === 1) {
            s.query = (s.query || '') + key;
            s.active = 0;
            s.top = 0;
            draw();
        }
    }

    screenEl.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        var k = e.key;
        if (!(k.length === 1 || /^(Arrow(Up|Down)|Enter|Escape|Backspace)$/.test(k))) return;
        e.preventDefault();
        userTookOver();
        press(k);
    });

    /* ── The demo that plays by itself ─────────────────────────────── */
    var demo = { running: false, done: false, timer: null };

    // The visitor clicked or pressed a key: stop the demo for good. If it was
    // still starting up, skip straight to the main menu so there is
    // something to try.
    function userTookOver() {
        if (demo.done) return;
        demo.done = true;
        demo.running = false;
        clearTimeout(demo.timer);
        if (text && text.startup) {
            clearTimers();
            text = null;
            stack = [];
            pushMenu(mainMenu());
        }
    }

    screenEl.addEventListener('pointerdown', userTookOver);
    screenEl.addEventListener('focus', userTookOver);

    function runDemo() {
        if (demo.done) return;
        demo.running = true;
        // [wait before this step in ms, what to do]
        var steps = [
            [700, function () { text.shell = ''; draw(); }],
            [500, function () { text.shell = './'; draw(); }],
            [180, function () { text.shell = './cl'; draw(); }],
            [180, function () { text.shell = './clix'; draw(); }],
            [180, function () { text.shell = './clix.sh'; draw(); }],
            [800, function () { boot(); }],
            [6200, function () { press('ArrowDown'); }],          // TV Shows
            [1200, function () { press('Enter'); }],
            [1500, function () { press('h'); }],
            [450, function () { press('a'); }],
            [450, function () { press('r'); }],
            [1800, function () { press('Enter'); }],              // Harbor Lights
            [1600, function () { press('ArrowDown'); }],          // Season 2
            [1100, function () { press('Enter'); }],
            [1600, function () { press('ArrowDown'); }],
            [700, function () { press('ArrowDown'); }],
            [700, function () { press('ArrowDown'); }],           // 4. Storm Warning (Part 2)
            [1400, function () { press('Enter'); }],
            [2000, function () { press('Enter'); }]               // Play from Plex
        ];
        var i = 0;
        (function next() {
            if (!demo.running || i >= steps.length) { demo.running = false; demo.done = true; return; }
            demo.timer = setTimeout(function () {
                if (!demo.running) return;
                steps[i][1]();
                i++;
                next();
            }, steps[i][0]);
        })();
    }

    /* ── Start ───────────────────────────────────────────────────── */
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
        // No moving demo: open straight on the main menu.
        demo.done = true;
        pushMenu(mainMenu());
    } else {
        showText({ lines: [], shell: '', hint: [['Enter', 'run ./clix.sh']], keys: { Enter: boot }, startup: true });
        var seen = new IntersectionObserver(function (entries) {
            if (!entries[0].isIntersecting) return;
            seen.disconnect();
            runDemo();
        }, { threshold: 0.6 });
        seen.observe(screenEl);
    }
})();
