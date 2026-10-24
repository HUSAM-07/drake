// Timeline for the Google OAuth verification demo (see build.mjs). Clip times are seconds into
// the raw recording; captions and zooms are seconds into that clip. `crop` is a rectangle of the
// raw recording in its own pixels: [x, y, width, height].
const CLIENT_ID = "441175152068-bcpsa7mof9h3qlr528k5l7u1kqbpjohd.apps.googleusercontent.com";

export default {
  app: "app.shipwith.si",
  clientId: CLIENT_ID,
  kicker: "Google OAuth verification · demo",
  headline: "How shipwith uses Google data.",
  subline: "shipwith runs AI assistants that do work for you. This recording shows each Google scope it asks for, used in the real app.",
  scopes: [
    ["openid email profile", "sign-in"],
    ["drive.file", "non-sensitive"],
    ["gmail.send", "sensitive"],
    ["documents", "sensitive"],
  ],
  outro: ["app.shipwith.si", "Privacy policy · app.shipwith.si/privacy", "Terms · app.shipwith.si/terms", "Contact · uni.husam@gmail.com"],

  timeline: [
    { card: "intro" },
    { card: "title" },

    { chapter: "signin", title: "Sign in to shipwith", sub: "Continue with Google asks only for your name and email.", scopes: [["openid email profile", "sign-in"]] },
    { clip: [0, 14], tag: "01 · Sign in", captions: [[0, 7, "Continue with Google on app.shipwith.si"], [7, 14, "Google shows shipwith's name and logo, basic profile only"]] },

    { chapter: "consent", title: "Connect Google", sub: "The consent screen names shipwith and lists exactly what it asks for.", scopes: [["gmail.send", "sensitive"], ["documents", "sensitive"], ["drive.file", "non-sensitive"]] },
    {
      clip: [14, 40],
      tag: "02 · Consent",
      captions: [[0, 6, "Connect apps → Connect Google"], [6, 16, "The OAuth client ID is in the address bar"], [16, 26, "Send email, Google Docs, and only Drive files shipwith uses"]],
      zooms: [{ at: [6, 16], crop: [0, 0, 1200, 80], label: "OAuth client ID in the URL" }],
    },

    { chapter: "send", title: "Send an email", sub: "A bot sends an email you asked for, only after you approve it. shipwith can't read your inbox.", scopes: [["gmail.send", "sensitive"]] },
    { clip: [40, 75], tag: "03 · gmail.send", captions: [[0, 10, "Ask a bot to email the agenda"], [10, 22, "Sending always waits for your approval"], [22, 35, "Approved: the email arrives, sent from your Gmail"]] },

    { chapter: "docs", title: "Write and read Google Docs", sub: "A bot creates a Doc, then reads a Doc you link and adds to it.", scopes: [["documents", "sensitive"], ["drive.file", "non-sensitive"]] },
    { clip: [75, 115], tag: "04 · documents", captions: [[0, 14, "Create a Google Doc from the chat"], [14, 28, "Read a Doc you link"], [28, 40, "Append a summary to it"]] },

    { chapter: "control", title: "You stay in control", sub: "Disconnect revokes access at Google. The privacy policy explains every use of Google data." },
    { clip: [115, 135], tag: "05 · Control", captions: [[0, 9, "Disconnect Google revokes shipwith's access"], [9, 20, "Privacy policy: Google user data and Limited Use"]] },

    { card: "outro" },
  ],
};
