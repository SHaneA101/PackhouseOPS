"""Read one public HTTPS document. Never forward workspace credentials."""
import http.client
import ipaddress
import re
import socket
import ssl
import time
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit, quote

from fastapi import HTTPException

MAX_TEXT = 30000
MAX_BYTES = 2_000_000


def public_url(value):
    try:
        value = value.strip()
        if len(value) > 2048 or re.search(r"[\x00-\x20\\]", value):
            raise ValueError
        parts = urlsplit(value)
        host = (parts.hostname or "").encode("idna").decode("ascii").lower()
        if (parts.scheme != "https" or parts.username is not None or parts.port not in (None,443)
                or not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}", host)
                or host.endswith((".local",".internal",".localhost",".home.arpa"))):
            raise ValueError
        return urlunsplit(("https",host,quote(parts.path or "/",safe="/%:@!$&'()*+,;=-._~"),
                           quote(parts.query,safe="=&%/:?+,;@!$()*-._~"),""))
    except (ValueError, UnicodeError):
        raise HTTPException(400, "Enter a public HTTPS page URL without login details or custom ports.")


class PublicConnection(http.client.HTTPSConnection):
    def connect(self):
        # Resolve once and connect to the checked address. TLS still checks the hostname.
        addresses = socket.getaddrinfo(self.host,443,type=socket.SOCK_STREAM)
        for _,_,_,_,address in addresses:
            ip = ipaddress.ip_address(address[0])
            if (not ip.is_global or ip.is_multicast or ip.is_reserved or
                (ip.version == 6 and (ip.ipv4_mapped or ip.sixtofour or ip.teredo or
                 ip in ipaddress.ip_network('64:ff9b::/96')))):
                raise HTTPException(400,"Only public internet pages are supported.")
        family,kind,proto,_,address = min(addresses,key=lambda item:item[0]!=socket.AF_INET)
        with socket.socket(family,kind,proto) as stream:
            stream.settimeout(self.timeout)
            stream.connect(address)
            self.sock = self._context.wrap_socket(stream,server_hostname=self.host)


def download(value, image=False):
    target=public_url(value)
    deadline=time.monotonic()+20
    limit=6_000_000 if image else MAX_BYTES
    try:
        for _ in range(5):
            parsed=urlsplit(target)
            connection=PublicConnection(parsed.hostname,timeout=6,context=ssl.create_default_context())
            try:
                path=parsed.path+("?"+parsed.query if parsed.query else "")
                connection.request("GET",path,headers={
                    "User-Agent":"PackhouseGuide/1.0",
                    "Accept":"image/jpeg,image/png,image/webp" if image else "text/html,text/plain",
                    "Accept-Encoding":"identity",
                })
                response=connection.getresponse()
                if response.status in (301,302,303,307,308):
                    target=public_url(urljoin(target,response.getheader("Location") or ""))
                    continue
                if response.status!=200:
                    raise HTTPException(422,f"Website returned HTTP {response.status}. Check the link or paste an approved excerpt.")
                content_type=response.headers.get_content_type()
                if image and content_type not in {"image/jpeg","image/png","image/webp"}:
                    raise HTTPException(422,"Choose a JPEG, PNG or WebP photo.")
                if not image and content_type not in {"text/html","text/plain","application/xhtml+xml"}:
                    raise HTTPException(422,"Use an HTML or plain text page. For PDFs paste the relevant text.")
                if response.getheader("Content-Encoding","identity").lower()!="identity":
                    raise HTTPException(422,"This site requires compression. Paste the relevant excerpt instead.")
                raw=bytearray()
                while block:=response.read1(65536):
                    if time.monotonic()>deadline:
                        raise TimeoutError
                    raw.extend(block)
                    if len(raw)>limit:
                        raise HTTPException(413,"Source too large. Choose a smaller page or photo.")
                if image:
                    return target,bytes(raw)
                charset=response.headers.get_content_charset() or "utf8"
                try:
                    text=raw.decode(charset,errors="replace")
                except (LookupError,UnicodeError):
                    text=raw.decode("utf8",errors="replace")
                return target,text,content_type
            finally:
                connection.close()
    except (OSError,http.client.HTTPException,UnicodeError,ValueError) as exc:
        raise HTTPException(422,"Unable to read the site. Check the URL or paste an approved excerpt.") from exc
    raise HTTPException(422,"Too many redirects. Paste the final HTTPS link.")


class Article(HTMLParser):
    ignored={"script","style","nav","header","footer","aside","form","svg","template","noscript","iframe","button"}
    blocks={"p","div","article","section","li","br","tr","h1","h2","h3","h4","h5","pre","main"}

    def __init__(self,url):
        super().__init__()
        self.url=url
        self.skip=[]
        self.title=[]
        self.in_title=False
        self.lines=[]
        self.photos={}

    def handle_starttag(self,tag,attrs):
        if tag in self.ignored:
            self.skip.append(tag)
        if self.skip:
            return
        if tag=="title":
            self.in_title=True
        elif tag in self.blocks:
            self.lines.append("\n")
        elif tag=="img" and len(self.photos)<24:
            info=dict(attrs)
            src=info.get("data-src") or info.get("src")
            if not src:
                return
            try:
                url=public_url(urljoin(self.url,src))
                self.photos[url]=(info.get("alt") or "")[:120]
            except (HTTPException,ValueError):
                pass

    def handle_endtag(self,tag):
        if self.skip:
            if tag==self.skip[-1]:
                self.skip.pop()
        elif tag=="title":
            self.in_title=False
        elif tag in self.blocks:
            self.lines.append("\n")

    def handle_data(self,data):
        if not self.skip:
            (self.title if self.in_title else self.lines).append(data+" ")


def preview(url):
    target,body,mime=download(url)
    page=Article(target)
    if mime=="text/plain":
        page.lines.append(body)
    else:
        page.feed(body)
        page.close()
    title=" ".join("".join(page.title).split()) or urlsplit(target).hostname
    lines=[" ".join(line.split()) for line in "".join(page.lines).splitlines()]
    text="\n".join(dict.fromkeys(line for line in lines if line))
    return dict(url=target,title=title[:150],text=text[:MAX_TEXT],truncated=len(text)>MAX_TEXT,
                images=[dict(url=src,alt=alt) for src,alt in page.photos.items()])

