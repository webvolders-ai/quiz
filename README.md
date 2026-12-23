# Quiz

A live quiz for a room full of friends. The questions are on the big screen, every team answers on a phone.

- **Play:** open the site, or scan the QR code on the big screen
- **Host:** open `host.html` on the laptop that is connected to the TV

No accounts, no player limit and no question limit. Teams type their answer or choose from options. Questions can have a photo, a second photo with the answer, and a song that plays for a set number of seconds. Slides can have a video.

## Hosting

1. Open `host.html` and load a quiz file, or make a new quiz there.
2. Press **Open the lobby**. Teams scan the code and pick a name.
3. Use **Next**, the space bar or the arrow keys. **P** plays the song again, **F** is full screen.
4. After each question you see every answer. Click a team to change right into wrong or the other way around.

If the laptop refreshes, the quiz continues where it was. Phones reconnect by themselves.

## Your quiz stays private

Questions, answers, photos and songs are kept in the host's browser and in the `.quiz.json` file you save. **Do not add that file to this repository if it is public.** `.gitignore` already skips it.

Phones and laptop talk through two free public MQTT servers (EMQX and HiveMQ), encrypted with a key made from the room code. Only team names, question text and answers go through them. Photos and songs never leave the laptop.

## Run it locally

```
npx serve .
```

It is plain HTML, CSS and JavaScript, so there is no build step. For GitHub Pages: Settings, Pages, deploy from branch `main`, folder `/ (root)`.

## Credits

[MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) and the [Poppins](https://fonts.google.com/specimen/Poppins) font (SIL Open Font License).
