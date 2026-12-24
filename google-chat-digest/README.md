# Google Chat digest (`@local/google-chat-digest`)

Reads your Google Chat conversations three times a day and shows a summary by subject in a sidebar of its own.

![A digest open beside the chat](../docs/evidence/google-chat-digest/digest-pt.png)

## Use

Press **Google Chat** in the main sidebar. The digest opens on the right, beside whatever is on the screen; press the button again or Escape to close it. A dot on the button marks a digest you have not opened.

- Each **subject** joins the messages about it from every conversation, with rich text, emojis, pending items, and links back to the conversations.
- Subjects that wait for an answer or have a deadline are marked **Needs attention**.
- **To do** gathers the pending items of every saved digest in one list, the ones that need attention first, with the subject and the conversation each came from. Tick one when it is done; it can be unticked under **Done** (the last 20) or in its digest. Nothing changes in Google Chat.
- **Media**: files from Drive, YouTube videos, and GIFs show a preview when your browser can load it. Files uploaded to Chat show a card that opens the message, because Google's server does not deliver their content.
- The last 30 digests stay in the list, and so do their pending items. The refresh button makes one now.

The routine runs at 09:00, 13:00, and 18:00, in the time zone of the computer that runs the harness. Change the times in **Settings**. The harness has to be running: a digest missed while it was off is made when it starts. Each digest starts where the previous one ended (at most 7 days back), and a period without messages makes none.

![The pending items of three digests in one list](../docs/evidence/chat-pendencias/lista-depois.png)

## Connect Google

Google's Chat MCP server (`https://chatmcp.googleapis.com/mcp/v1self`) only accepts clients created in a Google Cloud project, so each person creates their own once:

1. Open [Google's quick setup](https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true), choose **Desktop app**, and keep **Use this client for an AI-powered agent** selected. It also enables the Chat API and the Chat MCP API.
2. Paste the client ID and the client secret in the panel and press **Continue**, then **Sign in with Google**. Allow every permission.

If the harness runs on another computer, the page after the sign-in does not open. Copy its address and paste it in the panel.

A client created by hand (Google Auth Platform) works too. While its consent screen is in **Testing**, Google ends the sign-in after 7 days. A company account may need the administrator's permission. The [official guide](https://developers.google.com/workspace/chat/api/guides/configure-mcp-server) has the details.

## Security and privacy

- **Read-only**: the plugin asks only for the `chat.spaces.readonly`, `chat.messages.readonly`, and `chat.memberships.readonly` permissions and calls two search tools. It adds no tool to your agents.
- The messages of each period are sent to the default model of your harness. Digests are saved in `$DSH_HOME/data/google-chat-digest/digests.json`, readable only by you; messages are not saved. **Disconnect** revokes the access and keeps the digests; delete that file to remove them. After you connect again, the first digest covers the last 24 hours.
- The client secret and the refresh token stay in the harness credential store and never reach the browser.
- A message can try to give orders to the model. The request has no tools, and the Host removes from the answer every picture and every address that was not in the messages.
- Previews load only from Google Drive, YouTube, Giphy, and Tenor.

## Limits

- One digest reads up to about 600 messages and says so when some were left out. Each digest is one model request.
- Checked against the tool definitions Google publishes and a local stand-in. **Not yet tested with a real Google account.** The address that opens a message in Chat follows the format Chat uses today, which Google does not document.
- Needs DeepSeek Harness 0.3.0-rc.4 or newer.

## Testing

```bash
npm test
```

[`homolog/fake-google.mjs`](../homolog/fake-google.mjs) stands in for Google in the tests and in a real harness ([how](../homolog/README.md)).
