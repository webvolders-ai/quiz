# Quiz

A live quiz for a room full of friends. The questions are on the big screen, every team answers on a phone.

- **Play:** open the site, or scan the QR code on the big screen
- **Host:** open `host.html` on the laptop that is connected to the TV

No accounts, no player limit and no question limit. Teams type their answer or choose from options. Questions can have a photo, a second photo with the answer, and a song that plays for a set number of seconds. Slides can have a video, and you can use slides you made yourself.

## Hosting

1. Open `host.html` and load a quiz file, or make a new quiz there.
2. Press **Open the lobby**. Teams scan the code and pick a name.
3. Use **Next**, the space bar or the arrow keys. **P** plays the song again, **F** is full screen.
4. When time is up, press **Show answer**. You see every answer. Click a team to change right into wrong or the other way around.

If the laptop refreshes, press **Continue where you stopped**. Phones reconnect by themselves.

The scoreboard appears after the last question of each round. After the last round comes the top 3, one click at a time, and then all teams.

**Points:** a right answer is worth at least 500 points and up to 800 when it is sent right away. Double points questions are worth twice that.

**Timer:** set it for the whole quiz or per question in Edit quiz: no timer (the default), start it yourself, or let it start after 3 seconds. Points then go from 800 to 500 in one minute.

**Teams:** type the teams in Edit quiz, one per line, and they are revealed one by one before the lobby opens.

**Photos:** the photo with the answer appears in exactly the same place as the photo with the question. Or start zoomed in on a photo and zoom out with the answer.

**Practice:** tick this for a question that should not count. No points, no shots.

**Character:** add a cut-out picture in Edit quiz and it jumps into the screen when the answer is shown.

## Your own slides

Design the quiz in Google Slides, PowerPoint or Keynote, save it as a **PDF** and press **Load slides (PDF)**.

- Put a small label in the bottom left of a slide: `Q5` for question 5, `A5` for its answer, `VIDEO` for the slide with the video. Slides without a label are shown as they are, in order.
- Keep the bottom 15% of question and answer slides empty. The timer and the results cover it, and the label too.
- No slide with the answer? Then the answer is stamped on the slide with the question.
- A PDF has no animations. Duplicate a slide to build it up step by step.
- Changed something? Load the PDF again. Answers, songs and the video stay.

## Your quiz stays private

Questions, answers, photos and songs are kept in the host's browser and in the `.quiz.json` file you save. **Do not add that file to this repository if it is public.** `.gitignore` already skips it.

`.gitignore` skips PDF and PowerPoint files as well.

Phones and laptop talk through two free public MQTT servers (EMQX and HiveMQ), encrypted with a key made from the room code. Only team names, question text and answers go through them. Photos and songs never leave the laptop.

## Run it locally

```
npx serve .
```

It is plain HTML, CSS and JavaScript, so there is no build step. For GitHub Pages: Settings, Pages, deploy from branch `main`, folder `/ (root)`.

## Credits

[MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT), [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) and the [Poppins](https://fonts.google.com/specimen/Poppins) font (SIL Open Font License).
