# Security

GeneSift is made for one person on one computer.

- The server answers only to `localhost`. Requests with another host name are refused, which stops DNS rebinding.
- Requests that change something need a header that other websites cannot send.
- There are no accounts, because nobody else can reach the app. Do not put it on the internet as it is.
- Tables and studies are folders in `backend/storage`. Deleting a study removes its table too.
- Stored tables are plain arrays. Nothing that could run code is ever loaded.

To report a problem, write to the author through his [portfolio](https://muhammadsaadjadoon.netlify.app).
