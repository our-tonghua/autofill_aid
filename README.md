# Application Desk

A Chrome extension that keeps each person’s resumes in a folder, reads contact details and work history out of them, and fills job-application fields from the resume you mark as in use.

Written questions stay empty until you ask for a draft. Drafts can come from GPT, Claude, or any server that speaks the OpenAI chat format. Cursor does not publish an API for this, so it is not one of the providers.

## Set up

1. Install [Node.js](https://nodejs.org/) 20 or newer.
2. In this folder, run:

```bash
npm install
npm test
npm run build
```

3. Open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked**.
4. Select the `extension` folder that the build just created, not this project root.
5. Pin Application Desk. Use the toolbar icon for a quick fill, or open the side panel for the library.

After you change code, run `npm run build` again and click Reload on the extension card.

## Use it

- Create one folder per person. Upload PDF, DOCX, or TXT resumes into that folder, or paste the text if a PDF is only a scan. The original file is kept and placed in the application’s resume upload when you fill.
- **Load sample people** adds Mina Ellison and Arthur Okonkwo so you can try the desk before using a real resume.
- Press **Use** on the resume that should fill applications. Only one resume is active at a time.
- Open an application and choose **Fill this page**, or press Alt+Shift+F if Chrome assigned that shortcut.
- Fields filled from the resume get a green outline. Open **This page** in the desk to uncheck anything you do not want written.
- For essays and other questions, choose **Draft with AI**, read the answers, then **Fill selected**. AI answers get an orange outline.
- Add reusable replies under a profile, such as work authorization, so those questions fill without a model.

The parser is a best effort. Open the resume and correct anything it missed. **Improve parse with AI** asks your configured model to rebuild the profile from the text.

## AI keys

Keys are optional. Contact info, employment, education, and skills fill with no account.

In Settings, pick:

- **GPT** for OpenAI. The default model is `gpt-6-luna`.
- **Claude** for Anthropic. The default model is `claude-sonnet-5-5`.
- **OpenAI-compatible** for OpenRouter, LM Studio, Ollama’s OpenAI endpoint, or another `/v1/chat/completions` server. Put the base URL in the field, including `http://localhost:1234/v1` for a local server.

Use **Test connection** before trusting a draft. The key stays in this Chrome profile. An exported library does not include it.

## What it will not do

- Tick consent or terms checkboxes.
- Fill passwords, payment cards, Social Security numbers, or one-time codes.
- Invent employers, titles, dates, or degrees. If a factual question is not in the profile or a saved answer, the draft is left blank.
- Upload the resume into a cover letter, photo, or other file field. It only fills a field that looks like a resume or CV, and only when that field accepts the stored file type.

## Privacy

Resumes, profiles, and the original resume files are stored in this browser profile. The files stay on this computer in the extension’s local database. The extension can read form labels on sites you visit, which is the permission Chrome shows as access to site data. Resume text leaves the machine only when you click a draft or improve-parse button, and only to the provider you configured. The original file is sent to a site only when you fill that site’s resume upload.

PDF text extraction uses [PDF.js](https://github.com/mozilla/pdf.js), which is Apache-2.0. Its license is copied to `vendor/pdfjs/LICENSE` during the build.

## Try the fill engine without Chrome

```bash
npm run demo
```

Open http://127.0.0.1:4173 for a sample application, and http://127.0.0.1:4173/src/sidepanel/index.html for the desk. The preview can edit the library in this browser. Filling other tabs requires the loaded extension.
