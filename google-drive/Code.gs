/**
 * The Wedding Lens → Google Drive uploader (Google Apps Script).
 *
 * Saves photos sent by the wedding app into a folder in YOUR Google Drive.
 * Free: runs on your Google account, no API keys or billing needed.
 *
 * Setup (about 3 minutes):
 *  1. Go to https://script.google.com → New project.
 *  2. Delete everything in Code.gs and paste this whole file.
 *  3. Change SECRET_KEY below to any word you like (no spaces).
 *  4. Click Deploy → New deployment → gear icon → Web app.
 *       Execute as:      Me
 *       Who has access:  Anyone
 *     Click Deploy, allow the permissions it asks for, and copy the Web app URL.
 *  5. In the wedding app: Dashboard → Settings → Google Drive, paste the URL
 *     and the same secret key, press "Test connection", then switch it on.
 *
 * If you edit this script later: Deploy → Manage deployments → edit (pencil)
 * → Version: New version → Deploy. (The URL stays the same.)
 */

var SECRET_KEY = 'change-me';
var FOLDER_NAME = 'Wedding Lens Photos';
var MAX_BYTES = 8 * 1024 * 1024;

function doGet() {
  return json_({ ok: true, app: 'wedding-lens-drive' });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.key !== SECRET_KEY) return json_({ ok: false, error: 'Wrong secret key' });

    var folder = getFolder_(body.event);

    if (body.action === 'ping') {
      return json_({ ok: true, folder: folder.getName(), url: folder.getUrl() });
    }

    if (body.action === 'list') {
      var names = [];
      var files = folder.getFiles();
      while (files.hasNext()) names.push(files.next().getName());
      return json_({ ok: true, names: names });
    }

    // Default action: save one photo.
    var name = String(body.name || 'photo.jpg').replace(/[\\\/:*?"<>|]/g, '_').slice(0, 150);
    if (folder.getFilesByName(name).hasNext()) return json_({ ok: true, duplicate: true });

    var match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(body.data || ''));
    if (!match) return json_({ ok: false, error: 'Not an image' });
    var bytes = Utilities.base64Decode(match[2]);
    if (bytes.length > MAX_BYTES) return json_({ ok: false, error: 'Image too large' });

    var file = folder.createFile(Utilities.newBlob(bytes, match[1], name));
    if (body.description) file.setDescription(String(body.description).slice(0, 1000));
    return json_({ ok: true, id: file.getId() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

/** Main folder (created once), with a sub-folder per extra event if used. */
function getFolder_(eventName) {
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var root = null;
    var rootId = props.getProperty('rootFolderId');
    if (rootId) {
      try {
        root = DriveApp.getFolderById(rootId);
        if (root.isTrashed()) root = null;
      } catch (e) {
        root = null;
      }
    }
    if (!root) {
      root = DriveApp.createFolder(FOLDER_NAME);
      props.setProperty('rootFolderId', root.getId());
    }
    if (!eventName || eventName === 'default') return root;

    var key = 'event:' + eventName;
    var subId = props.getProperty(key);
    if (subId) {
      try {
        var sub = DriveApp.getFolderById(subId);
        if (!sub.isTrashed()) return sub;
      } catch (e) {}
    }
    var created = root.createFolder(String(eventName).slice(0, 100));
    props.setProperty(key, created.getId());
    return created;
  } finally {
    lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
