document.addEventListener('DOMContentLoaded', () => {
    // --- DOM ELEMENTS ---
    const terminal = document.getElementById('terminal');
    const screenContent = document.getElementById('screen-content');
    const outputArea = document.getElementById('output-area');
    const userInput = document.getElementById('userInput');
    const promptLine = document.getElementById('prompt-line');
    const promptText = document.getElementById('prompt-text');
    const fileInput = document.getElementById('file-input');
    const modalContainer = document.getElementById('modal-container');
    const modalBody = document.getElementById('modal-body');
    const modalCloseButton = document.getElementById('modal-close-button');

    // --- STATE ---
    let fileSystem = { type: 'directory', children: {} };
    let currentPath = [];
    let commandHistory = [];
    let historyIndex = -1;
    let isCommandRunning = false;
    const bootSequence = ["Booting Portfolio OS v4.0...", "...", "Initializing virtual file system...", "...", "Welcome. Type 'help' for a list of commands."];

    // --- UTILITY FUNCTIONS ---
    const scrollToBottom = () => screenContent.scrollTop = screenContent.scrollHeight;
    const print = (text, isHTML = false) => {
        const p = document.createElement('p');
        if (isHTML) {
            p.innerHTML = text;
        } else {
            p.textContent = text;
        }
        outputArea.appendChild(p);
        scrollToBottom();
    };
    const updatePrompt = () => {
        const pathString = `~/${currentPath.join('/')}`;
        promptText.textContent = `user@portfolio:${pathString}$`;
    };
    const getCurrentNode = () => {
        return currentPath.reduce((node, segment) => node?.children?.[segment], fileSystem);
    };
    const sanitize = (str) => str.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const openModal = () => modalContainer.style.display = "flex";
    const closeModal = () => {
        modalContainer.style.display = "none";
        modalBody.innerHTML = '';
    };
    modalCloseButton.onclick = closeModal;
    window.onclick = (event) => {
        if (event.target == modalContainer) closeModal();
    };

    // --- LOCAL STORAGE LOGIC ---
    const saveFileSystem = () => {
        try {
            localStorage.setItem('portfolioFileSystem', JSON.stringify(fileSystem));
        } catch (e) {
            console.error("Error saving to localStorage", e);
            print("Warning: Could not save file system. Storage may be full.");
        }
    };

    const loadFileSystem = async () => {
        const savedFS = localStorage.getItem('portfolioFileSystem');
        if (savedFS) {
            fileSystem = JSON.parse(savedFS);
        } else {
            try {
                const response = await fetch('files.json');
                if (!response.ok) throw new Error('Network error');
                fileSystem = await response.json();
            } catch (error) {
                print("FATAL: Could not load default file system.", false);
            }
        }
    };

    // --- COMMANDS MAP ---
    const commands = {
        help: {
            description: "Shows this help message.",
            execute: async () => {
                const commandList = Object.keys(commands).map(key => {
                    return `  ${key.padEnd(12)} - ${commands[key].description}`;
                }).join('\n');
                print(`Available commands:\n${commandList}`, false);
            }
        },
        neofetch: {
            description: "Displays system (portfolio) information.",
            execute: async () => {
                const asciiArt = `
          'c.'
          lN.
   .d,    :N,    .d,
   'o:o,  lN,  'o:o,
     :Nkl'oN. 'oNk:
     .d,' .d,  .d,
      ..    ..  ..
                `;
                const info = `
<div class="neofetch-grid">
    <div class="ascii">${sanitize(asciiArt)}</div>
    <div class="info">
        <p><span class="label">User:</span>      Student / Developer</p>
        <p><span class="label">Skills:</span>    JavaScript, HTML, CSS</p>
        <p><span class="label">Projects:</span>  'cd projects' then 'ls'</p>
        <p><span class="label">GitHub:</span>    <a href="https://github.com" target="_blank">github.com</a></p>
    </div>
</div>`;
                print(info, true);
            }
        },
        ls: {
            description: "Lists directory contents.",
            execute: async () => {
                const node = getCurrentNode();
                if (node?.type !== 'directory') return print("Error: Not a directory.");
                const children = Object.keys(node.children);
                if (children.length === 0) return print("Directory is empty.");
                const listing = children.map(name => {
                    return node.children[name].type === 'directory' ? `${name}/` : name;
                }).sort().join('    ');
                print(listing);
            }
        },
        cd: {
            description: "Changes directory.",
            execute: async (args) => {
                const target = args[0] || '';
                if (target === '/' || target === '~') {
                    currentPath = [];
                } else if (target === '..' || target === '../') {
                    if (currentPath.length > 0) currentPath.pop();
                } else {
                    const node = getCurrentNode();
                    const nextNode = node?.children?.[target];
                    if (nextNode?.type === 'directory') {
                        currentPath.push(target);
                    } else {
                        print(`cd: no such directory: ${target}`);
                    }
                }
                updatePrompt();
            }
        },
        open: {
            description: "Displays a file's content or opens a link.",
            execute: async (args) => {
                if (!args[0]) return print("usage: open <filename>");
                const node = getCurrentNode()?.children?.[args[0]];
                if (!node) return print(`open: file not found: ${args[0]}`);

                modalBody.innerHTML = `<p>${sanitize(node.description || '')}</p>`;
                const path = node.path;

                switch (node.type) {
                    case 'image':
                        const img = document.createElement('img');
                        img.src = path;
                        img.alt = args[0];
                        modalBody.appendChild(img);
                        openModal();
                        break;
                    case 'video':
                        const video = document.createElement('video');
                        video.src = path;
                        video.controls = true;
                        video.autoplay = true;
                        modalBody.appendChild(video);
                        openModal();
                        break;
                    case 'link':
                        print(`Opening link: ${path}`);
                        window.open(path, '_blank');
                        break;
                    case 'code':
                        if (path.startsWith('data:')) {
                            const text = atob(path.split(',')[1]);
                            const pre = document.createElement('pre');
                            pre.textContent = text;
                            modalBody.appendChild(pre);
                        } else {
                            const res = await fetch(path);
                            const text = await res.text();
                            const pre = document.createElement('pre');
                            pre.textContent = text;
                            modalBody.appendChild(pre);
                        }
                        openModal();
                        break;
                    default:
                        print(`Cannot open file of type '${node.type}'.`);
                }
            }
        },
        mkdir: {
            description: "Creates a new directory.",
            execute: async (args) => {
                if (!args[0]) return print("usage: mkdir <directory_name>");
                const dirName = args[0];
                const node = getCurrentNode();
                if (node.children[dirName]) {
                    return print(`mkdir: cannot create directory ‘${dirName}’: File exists`);
                }
                node.children[dirName] = { type: 'directory', children: {} };
                saveFileSystem();
                print(`Directory '${dirName}' created.`);
            }
        },
        rm: {
            description: "Removes a file or empty directory.",
            execute: async (args) => {
                if (!args[0]) return print("usage: rm <name>");
                const name = args[0];
                const node = getCurrentNode();
                if (!node.children[name]) return print(`rm: cannot remove '${name}': No such file`);
                delete node.children[name];
                saveFileSystem();
                print(`'${name}' deleted.`);
            }
        },
        'sudo upload': {
            description: "Uploads a file (saved in browser storage).",
            execute: async () => {
                return new Promise(resolve => {
                    fileInput.onchange = (event) => {
                        const file = event.target.files[0];
                        if (!file) { print("Upload cancelled."); return resolve(); }
                        const reader = new FileReader();
                        reader.onload = (e) => {
                            const dataUrl = e.target.result;
                            const description = prompt("Enter a description:");
                            if (description === null) { print("Upload cancelled."); return resolve(); }
                            const type = prompt("Enter type (image, video, code):");
                            if (type === null) { print("Upload cancelled."); return resolve(); }
                            
                            const node = getCurrentNode();
                            if (node.children[file.name]) {
                                print(`Error: File named '${file.name}' already exists.`);
                                return resolve();
                            }
                            node.children[file.name] = { type, path: dataUrl, description };
                            saveFileSystem();
                            print(`File '${file.name}' uploaded (saved to this browser).`);
                            resolve();
                        };
                        reader.readAsDataURL(file);
                    };
                    fileInput.click();
                });
            }
        },
        theme: {
            description: "Changes terminal theme. Usage: theme [green|amber|blue]",
            execute: async (args) => {
                const themes = ['green', 'amber', 'blue'];
                if (!args[0] || !themes.includes(args[0])) {
                    return print(`Available themes: ${themes.join(', ')}`);
                }
                terminal.className = 'terminal';
                terminal.classList.add(`theme-${args[0]}`);
                print(`Theme set to ${args[0]}.`);
            }
        },
        clear: {
            description: "Clears the terminal screen.",
            execute: async () => outputArea.innerHTML = ''
        },
        date: {
            description: "Displays the current date and time.",
            execute: async () => print(new Date().toLocaleString())
        },
        whoami: {
            description: "Displays the current user.",
            execute: async () => print("user")
        },
        echo: {
            description: "Prints a message to the screen.",
            execute: async (args) => print(args.join(' '))
        }
    };

    // --- CORE LOGIC ---
    const processCommand = async (cmdString) => {
        isCommandRunning = true;
        print(`<span style="color: var(--primary-color);">${sanitize(promptText.textContent)}</span> ${sanitize(cmdString)}`, true);
        const parts = cmdString.trim().split(' ');
        const commandName = parts[0];
        const args = parts.slice(1);
        let command;
        if (commandName === 'sudo' && args[0] === 'upload') {
            command = commands['sudo upload'];
        } else {
            command = commands[commandName];
        }
        if (command) {
            await command.execute(args);
        } else if (commandName) {
            print(`Command not found: ${commandName}.`);
        }
        isCommandRunning = false;
        userInput.focus();
    };
    const typeLine = (line, callback) => {
        let i = 0;
        const p = document.createElement('p');
        outputArea.appendChild(p);
        const interval = setInterval(() => {
            p.textContent += line[i];
            i++;
            scrollToBottom();
            if (i >= line.length) {
                clearInterval(interval);
                if (callback) callback();
            }
        }, 30);
    };
    const runBootSequence = (index = 0, finalCallback) => {
        if (index < bootSequence.length) {
            typeLine(bootSequence[index], () => runBootSequence(index + 1, finalCallback));
        } else if (finalCallback) {
            finalCallback();
        }
    };

    // --- INITIALIZATION ---
    const init = async () => {
        userInput.addEventListener('keydown', (e) => {
            if (isCommandRunning) return;
            if (e.key === 'Enter') {
                const command = userInput.value.trim();
                if (command) {
                    commandHistory.unshift(userInput.value);
                }
                historyIndex = -1;
                processCommand(command);
                userInput.value = '';
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (historyIndex < commandHistory.length - 1) {
                    historyIndex++;
                    userInput.value = commandHistory[historyIndex];
                    userInput.setSelectionRange(userInput.value.length, userInput.value.length);
                }
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (historyIndex > 0) {
                    historyIndex--;
                    userInput.value = commandHistory[historyIndex];
                    userInput.setSelectionRange(userInput.value.length, userInput.value.length);
                } else {
                    historyIndex = -1;
                    userInput.value = '';
                }
            }
        });

        terminal.addEventListener('click', () => userInput.focus());

        runBootSequence(0, async () => {
            await loadFileSystem();
            updatePrompt();
            promptLine.style.visibility = 'visible';
            userInput.focus();
        });
    };

    init();
});
