import { IoToast } from "@pagopa/io-app-design-system";
import Clipboard from "@react-native-clipboard/clipboard";

/**
 * Copy a text to the device clipboard and give a feedback.
 */
export const clipboardSetStringWithFeedback = (text: string) => {
  Clipboard.setString(text);

  IoToast.success("Copied to clipboard");
};
