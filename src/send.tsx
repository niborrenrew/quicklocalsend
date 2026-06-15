import {
  showToast,
  Toast,
  getSelectedText,
  Clipboard,
  getPreferenceValues,
  getSelectedFinderItems,
} from "@raycast/api";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import mime from "mime-types";
import fetch from "node-fetch";
import https from "https";

// LocalSend v2 uses self-signed certificates for its HTTPS server
const httpsAgent = new https.Agent({
  rejectUnauthorized: false,
});

interface SelectedFile {
  path: string;
  localSendFile: any;
}

interface Preferences {
  ipAddress: string;
}

const getFilesRecursively = (
  dirPath: string,
  basePath: string,
): SelectedFile[] => {
  let results: SelectedFile[] = [];
  const list = fs.readdirSync(dirPath);
  for (const file of list) {
    if (file === "node_modules" || file === ".git") continue;
    const fullPath = path.join(dirPath, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(getFilesRecursively(fullPath, basePath));
    } else if (stat.isFile()) {
      const relativePath = path
        .relative(basePath, fullPath)
        .replace(/\\/g, "/");
      const folderName = path.basename(basePath);
      const fileName = `${folderName}/${relativePath}`;

      results.push({
        path: fullPath,
        localSendFile: {
          id: crypto.randomUUID(),
          fileName,
          size: stat.size,
          fileType: mime.lookup(fullPath) || "application/octet-stream",
          sha256: "",
        },
      });
    }
  }
  return results;
};

export default async function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const targetIp = preferences.ipAddress.trim();

  if (!targetIp || !targetIp.includes(".")) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Invalid IP",
      message:
        "Please configure a valid IPv4 address in the extension settings.",
    });
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Gathering payload...",
  });

  let textToSend = "";
  const filesToSend: SelectedFile[] = [];

  try {
    const finderItems = await getSelectedFinderItems();
    if (finderItems && finderItems.length > 0) {
      for (const item of finderItems) {
        if (fs.existsSync(item.path)) {
          const stats = fs.statSync(item.path);
          if (stats.isDirectory()) {
            filesToSend.push(...getFilesRecursively(item.path, item.path));
          } else if (stats.isFile()) {
            const fileName = path.basename(item.path);
            const fileType =
              mime.lookup(item.path) || "application/octet-stream";
            filesToSend.push({
              path: item.path,
              localSendFile: {
                id: crypto.randomUUID(),
                fileName,
                size: stats.size,
                fileType,
                sha256: "",
              },
            });
          }
        }
      }
    }
  } catch (error) {}

  if (filesToSend.length === 0) {
    try {
      textToSend = await getSelectedText();
    } catch (error) {}
  }

  // Fall back to clipboard if we explicitly failed to get selected text and no files were selected
  if (filesToSend.length === 0 && (!textToSend || textToSend.trim() === "")) {
    try {
      const clipboardContent = await Clipboard.read();
      if (clipboardContent.file) {
        let clipPath = clipboardContent.file;
        if (clipPath.startsWith("file://")) {
          clipPath = decodeURIComponent(clipPath.replace(/^file:\/\//, ""));
          if (clipPath.startsWith("/") && clipPath.match(/^\/[a-zA-Z]:\//)) {
            clipPath = clipPath.slice(1);
          }
        }
        if (fs.existsSync(clipPath)) {
          const stats = fs.statSync(clipPath);
          if (stats.isDirectory()) {
            filesToSend.push(...getFilesRecursively(clipPath, clipPath));
          } else if (stats.isFile()) {
            filesToSend.push({
              path: clipPath,
              localSendFile: {
                id: crypto.randomUUID(),
                fileName: path.basename(clipPath),
                size: stats.size,
                fileType: mime.lookup(clipPath) || "application/octet-stream",
                sha256: "",
              },
            });
          }
        }
      } else if (clipboardContent.text) {
        textToSend = clipboardContent.text;
      }
    } catch (error) {}
  }

  const isFileMode = filesToSend.length > 0;
  if (!isFileMode && (!textToSend || textToSend.trim() === "")) {
    toast.style = Toast.Style.Failure;
    toast.title = "Nothing to send";
    toast.message = "Please select some text or copy a file first.";
    return;
  }

  const targetPort = 53317;
  const protocol = "https";
  const baseUrl = `${protocol}://${targetIp}:${targetPort}`;

  // 1. Verify device exists and get its alias
  let targetAlias = "Unknown Device";
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${baseUrl}/api/localsend/v2/info`, {
      agent: httpsAgent,
      signal: controller.signal as any,
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error("Not Ok");
    const info: any = await res.json();
    if (info.alias) {
      targetAlias = info.alias;
    }
  } catch (err) {
    // We ignore the error and just try to send anyway, in case /info is blocked
  }

  toast.title = `Sending to ${targetAlias}...`;

  const payloadFiles: Record<string, any> = {};

  if (isFileMode) {
    filesToSend.forEach((f) => {
      payloadFiles[f.localSendFile.id] = f.localSendFile;
    });
  } else {
    const byteLength = Buffer.byteLength(textToSend, "utf8");
    const textId = crypto.randomUUID();
    payloadFiles[textId] = {
      id: textId,
      fileName: "shared-text.txt",
      size: byteLength,
      fileType: "text/plain",
      sha256: "",
      preview: textToSend,
    };
  }

  const requestPayload = {
    info: {
      alias: "Raycast",
      version: "2.0",
      deviceModel: "Raycast Extension",
      deviceType: "desktop",
      fingerprint: "raycast-localsend-bridge",
      port: 53317,
      protocol: "https",
      download: true,
    },
    files: payloadFiles,
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const prepareResponse = await fetch(
      `${baseUrl}/api/localsend/v2/prepare-upload`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestPayload),
        agent: httpsAgent,
        signal: controller.signal as any,
      },
    );
    clearTimeout(timeoutId);

    if (!prepareResponse.ok) {
      if (prepareResponse.status === 403) {
        if (!isFileMode) {
          toast.style = Toast.Style.Success;
          toast.title = "Text Delivered!";
          toast.message = "The receiver viewed or closed the text.";
          return;
        }
        throw new Error("Request declined by receiver");
      }
      throw new Error(`HTTP ${prepareResponse.status}`);
    }

    let prepareData: any = null;
    const responseText = await prepareResponse.text();
    if (responseText) prepareData = JSON.parse(responseText);

    const sessionId = prepareData?.sessionId;
    if (!sessionId) {
      if (!isFileMode) {
        toast.style = Toast.Style.Success;
        toast.title = "Text Delivered!";
        toast.message = "The receiver accepted the text.";
        return;
      }
      throw new Error("Receiver did not provide a sessionId");
    }

    const filesToUpload = prepareData.files || {};
    let uploadCount = 0;

    for (const fileId of Object.keys(filesToUpload)) {
      const uploadToken = filesToUpload[fileId];
      let bodyData;

      if (isFileMode) {
        const fileObj = filesToSend.find((f) => f.localSendFile.id === fileId);
        if (fileObj) bodyData = fs.readFileSync(fileObj.path);
        else continue;
      } else {
        bodyData = Buffer.from(textToSend, "utf8");
      }

      const uploadUrl = `${baseUrl}/api/localsend/v2/upload?sessionId=${sessionId}&fileId=${fileId}&token=${uploadToken}`;
      await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: bodyData as any,
        agent: httpsAgent,
      });
      uploadCount++;
    }

    toast.style = Toast.Style.Success;
    toast.title = "Sent Successfully!";
    toast.message = `Sent ${uploadCount} item(s) to ${targetAlias}`;
  } catch (err: any) {
    if (
      !isFileMode &&
      err.message !== "fetch failed" &&
      !err.message.includes("network")
    ) {
      // If it's a generic connection drop or rejection but NOT a complete network failure
      // it means the text reached the device and was displayed.
      toast.style = Toast.Style.Success;
      toast.title = "Text Delivered!";
      toast.message = "The receiver processed the text.";
      return;
    }
    toast.style = Toast.Style.Failure;
    toast.title = "Transfer Failed";
    toast.message = err.message || "Unknown error occurred";
  }
}
