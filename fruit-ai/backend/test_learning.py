import tempfile
import unittest
from unittest.mock import patch
from io import BytesIO
from pathlib import Path
from fastapi import HTTPException
from PIL import Image
from app.learning import Lesson, Library, Link, learning_routes
from app.web_source import public_url, PublicConnection, preview


class LearningTests(unittest.TestCase):
    def test_reader_selects_page_text_and_links(self):
        html = """<title>Plum notes</title><nav>Ignore</nav><script>alert(1)</script>
        <p>Fruit <b>size</b></p><img alt="Plum" src="../img.jpg"><img src="data:xxx">
        <footer>Ignore</footer>"""
        with patch("app.web_source.download",return_value=("https://example.org/grow/plum",html,"text/html")):
            lesson = preview("https://example.org")
        self.assertEqual(lesson["title"], "Plum notes")
        self.assertEqual(lesson["text"], "Fruit size")
        self.assertEqual(lesson["images"],[{"url":"https://example.org/img.jpg","alt":"Plum"}])

    def test_public_web_only(self):
        for url in ["http://example.org","https://localhost","https://admin@example.org",
                    "https://example.org:3000","file:///notes", "https://127.0.0.1/"]:
            with self.assertRaises(HTTPException):
                public_url(url)
        with patch("app.web_source.socket.getaddrinfo",return_value=[(2,1,0,"",("192.168.1.2",443))]):
            with self.assertRaises(HTTPException):
                PublicConnection("example.org").connect()

    def test_training_persists_updates_and_forgets(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=Path(tmp)/"guide.db"
            library=Library(db)
            lesson=Lesson(title="Sunburn",url="https://example.org",text="A red patch on a plum")
            library.change(lesson)
            self.assertEqual(Library(db).search("red patch")[0]["url"],"https://example.org/")
            with self.assertRaises(HTTPException):
                library.change(lesson)
            edited=Lesson(**library.sources()[0])
            edited.text="Notes about a different disorder"
            library.change(edited)
            self.assertFalse(library.search("red patch"))
            self.assertTrue(library.search("different"))
            with self.assertRaises(HTTPException):
                library.change(edited,remove=True)
            library.change(Lesson(**library.sources()[0]),remove=True)
            self.assertFalse(library.search("disorder"))

    def test_photo_preview_decodes_before_returning(self):
        with tempfile.TemporaryDirectory() as tmp:
            photo=next(route.endpoint for route in learning_routes(Path(tmp)).routes if route.path.endswith("/photo"))
            data=BytesIO()
            Image.new("RGB",(48,32),"purple").save(data,"PNG")
            url="https://example.org/fruit.png"
            with patch("app.learning.download",return_value=(url,data.getvalue())):
                result=photo(Link(url=url))
            self.assertEqual(result.media_type,"image/jpeg")
            self.assertEqual(Image.open(BytesIO(result.body)).size,(48,32))
            with patch("app.learning.download",return_value=(url,b"invalid")):
                with self.assertRaises(HTTPException):
                    photo(Link(url=url))

