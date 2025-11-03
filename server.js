// server.js (The Back-End Code)

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const app = express();
const PORT = 3000;
const DB_PATH = path.join(__dirname, 'files.json');
const ASSETS_DIR = path.join(__dirname, 'assets');

// Ensure the assets directory exists
fs.mkdirSync(ASSETS_DIR, { recursive: true });

app.use(express.json());

// --- HELPER FUNCTIONS ---

// Reads the JSON file system, creating it if it doesn't exist.
function readDatabase() {
    if (!fs.existsSync(DB_PATH)) {
        const root = { type: 'directory', children: {} };
        writeDatabase(root);
        return root;
    }
    try {
        const data = fs.readFileSync(DB_PATH, 'utf-8');
        return JSON.parse(data);
    } catch (error) {
        console.error("Error reading or parsing files.json:", error);
        // If the file is corrupt, return a default empty structure
        return { type: 'directory', children: {} };
    }
}

// Writes data to the JSON file system.
function writeDatabase(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

// Safely navigates the file system tree.
function navigateToPath(db, pathArray) {
    let currentNode = db;
    for (const segment of pathArray) {
        // Path traversal check
        if (!segment || segment.includes('..') || segment.includes('/')) {
            return null;
        }
        if (currentNode?.type === 'directory' && currentNode.children?.[segment]) {
            currentNode = currentNode.children[segment];
        } else {
            return null; // Path segment not found
        }
    }
    return currentNode;
}


// --- SECURE FILE UPLOAD CONFIG (Multer) ---

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, ASSETS_DIR),
    filename: (req, file, cb) => {
        const randomName = crypto.randomBytes(16).toString('hex');
        const extension = path.extname(file.originalname);
        cb(null, randomName + extension);
    }
});
const upload = multer({ storage: storage });


// --- API ENDPOINTS ---

// Get the entire file system structure
app.get('/api/fs', (req, res) => res.json(readDatabase()));

// Create a new directory
app.post('/api/mkdir', (req, res) => {
    const { pathArray, dirName } = req.body;
    // Validate directory name
    if (!dirName || !pathArray || dirName.includes('/') || dirName.includes('..')) {
        return res.status(400).json({ message: 'Error: Invalid directory name.' });
    }

    const db = readDatabase();
    const targetDir = navigateToPath(db, pathArray);

    if (targetDir?.type !== 'directory') {
        return res.status(404).json({ message: 'Error: Path not found.' });
    }
    if (targetDir.children[dirName]) {
        return res.status(409).json({ message: `mkdir: cannot create directory ‘${dirName}’: File exists` });
    }
    targetDir.children[dirName] = { type: 'directory', children: {} };
    writeDatabase(db);
    res.status(201).json({ message: `Directory '${dirName}' created.` });
});

// Upload a new file
app.post('/upload', upload.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).send({ message: 'Error: No file uploaded.' });
    }

    const { displayName, type, description, pathArray } = req.body;

    // Clean up the uploaded file if validation fails
    const cleanup = () => fs.unlinkSync(req.file.path);

    if (!displayName || !type || !pathArray) {
        cleanup();
        return res.status(400).json({ message: 'Error: Missing required file information.' });
    }

    const db = readDatabase();
    const targetDir = navigateToPath(db, JSON.parse(pathArray));

    if (targetDir?.type !== 'directory') {
        cleanup();
        return res.status(404).json({ message: 'Error: Upload path not found.' });
    }
    if (targetDir.children[displayName]) {
        cleanup();
        return res.status(409).json({ message: `Error: File named '${displayName}' already exists.` });
    }

    targetDir.children[displayName] = {
        type,
        path: `assets/${req.file.filename}`, // Use the safe, unique filename
        description: description || ''
    };
    writeDatabase(db);
    res.status(201).json({ message: `File '${displayName}' uploaded successfully!` });
});

// Remove a file or an empty directory
app.post('/api/rm', (req, res) => {
    const { pathArray, name } = req.body;
    if (!name || !pathArray) {
        return res.status(400).json({ message: 'Error: Missing path or name.' });
    }

    const db = readDatabase();
    const targetDir = navigateToPath(db, pathArray);
    const itemToDelete = targetDir?.children?.[name];

    if (!itemToDelete) {
        return res.status(404).json({ message: `rm: cannot remove '${name}': No such file or directory` });
    }

    if (itemToDelete.type === 'directory') {
        if (Object.keys(itemToDelete.children).length > 0) {
            return res.status(400).json({ message: `rm: cannot remove '${name}': Directory not empty.` });
        }
    } else if (itemToDelete.path) { // It's a file with a physical path
        const physicalPath = path.join(__dirname, itemToDelete.path);
        if (fs.existsSync(physicalPath)) {
            fs.unlinkSync(physicalPath);
        }
    }

    delete targetDir.children[name];
    writeDatabase(db);
    res.status(200).json({ message: `'${name}' deleted.` });
});


// --- STATIC FILE SERVING ---
// Serve the main directory (for index.html, etc.) and the assets folder
app.use(express.static(__dirname));
app.use('/assets', express.static(ASSETS_DIR));

app.listen(PORT, () => console.log(`Server is running at http://localhost:${PORT}`));
