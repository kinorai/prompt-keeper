import { toast } from "sonner";

// Text still loading goes in as a promise, inside the tap that asked for it: Safari refuses a
// write that starts after an await
export const copyToClipboard = async (text: string | Promise<string>, successMessage = "Copied to clipboard") => {
  try {
    if (typeof text === "string") await navigator.clipboard.writeText(text);
    else {
      const blob = text.then((loaded) => new Blob([loaded], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    }
    toast.success(successMessage);
  } catch (err) {
    console.error("Failed to copy: ", err);
    toast.error("Failed to copy to clipboard");
  }
};
