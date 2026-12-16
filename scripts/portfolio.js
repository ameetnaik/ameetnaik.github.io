const portfolioReady = (async () => {
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(label, url) {
    if (!url) return element("span", label);
    const anchor = element("a", label);
    anchor.href = url;
    const icon = element("span", "↗", "arrow");
    icon.setAttribute("aria-hidden", "true");
    anchor.append(" ", icon);
    return anchor;
  }

  function fill(selector, entries, render) {
    document.querySelector(selector).replaceChildren(...entries.map(render));
  }

  function render(data) {
    const { hero, labels } = data;
    document.title = data.name + " — " + labels.portfolio;
    document.querySelector('meta[name="description"]').content = data.description;
    for (const node of document.querySelectorAll("[data-name]")) {
      node.textContent = data.name;
    }
    for (const node of document.querySelectorAll("[data-label]")) {
      node.textContent = labels[node.dataset.label];
    }
    for (const node of document.querySelectorAll("[data-aria-label]")) {
      node.setAttribute("aria-label", labels[node.dataset.ariaLabel]);
    }
    document.querySelector("[data-role]").textContent = data.role;
    document.querySelector("[data-explore]").textContent = hero.actionLabel;
    document.querySelector(".tagline").textContent = hero.tagline;

    const title = document.querySelector(".title");
    title.setAttribute("aria-label", hero.headline);
    const words = hero.headline.trim().split(/\s+/);
    const lastWord = words.length > 1 ? words.pop() : "";
    title.querySelector(".title-line-one").textContent = words.join(" ");
    const secondLine = title.querySelector(".title-line-two");
    secondLine.textContent = lastWord;
    secondLine.hidden = !lastWord;

    const portrait = document.querySelector(".portrait");
    if (data.portrait?.src) {
      portrait.src = data.portrait.src;
      portrait.alt = data.portrait.alt;
    } else {
      portrait.remove();
    }
    document.querySelector("[data-copyright-year]").textContent = new Date().getFullYear();

    fill("[data-contact]", data.contact, ({ label, url }) => {
      const item = element("li");
      item.append(link(label, url));
      return item;
    });

    fill("[data-bio]", data.bio, paragraph => element("p", paragraph));

    fill("[data-timeline]", data.timeline, ({ period, title, organization, description }) => {
      const item = element("li");
      const content = element("div", null, "timeline-entry");
      content.append(element("h3", title), element("p", organization, "entry-detail"));
      if (description) content.append(element("p", description, "timeline-description"));
      item.append(element("span", period, "timeline-period"), content);
      return item;
    });

    const certifications = [...data.certifications].sort((first, second) => {
      const firstDate = String(first.issuedOn ?? first.year ?? "");
      const secondDate = String(second.issuedOn ?? second.year ?? "");
      return secondDate.localeCompare(firstDate);
    });
    const hasCertifications = certifications.length > 0;
    document.querySelector("#certifications").hidden = !hasCertifications;
    document.querySelector('.hero-nav a[href="#certifications"]').parentElement.hidden = !hasCertifications;
    const today = new Date().toISOString().slice(0, 10);
    fill("[data-certifications]", certifications, ({ name, issuer, issuedOn, year, expiresOn, url }) => {
      const item = element("li");
      const content = element("div");
      const title = element("h3");
      const expired = expiresOn && expiresOn < today;
      const detail = expired ? issuer + " · " + labels.certificationExpired + " " + expiresOn.slice(0, 4) : issuer;
      title.append(link(name, url));
      content.append(title, element("p", detail, "entry-detail"));
      item.append(content);
      const issuedYear = issuedOn?.slice(0, 4) ?? year;
      if (issuedYear) item.append(element("span", labels.certificationIssued + " " + issuedYear, "entry-year"));
      return item;
    });

    fill("[data-projects]", data.projects, ({ name, language, description, url, links = [] }) => {
      const item = element("li");
      const title = element("h3");
      title.append(link(name, url));
      item.append(title, element("p", description, "project-description"));
      if (language) item.append(element("p", language, "project-language"));
      if (links.length) {
        const resources = element("ul", null, "project-links");
        for (const { label, url } of links) {
          const resource = element("li");
          resource.append(link(label, url));
          resources.append(resource);
        }
        item.append(resources);
      }
      return item;
    });

    function writingEntry({ name, detail, year, url }) {
      const item = element("li");
      const content = element("div");
      const title = element("h4");
      title.append(link(name, url));
      content.append(title, element("p", detail, "entry-detail"));
      item.append(content);
      if (year) item.append(element("time", year, "entry-year"));
      return item;
    }

    fill("[data-blogs]", data.blogs, writingEntry);
    fill("[data-publications]", data.publications, writingEntry);
  }

  function showStatus(...parts) {
    const status = document.querySelector("[data-load-status]");
    status.replaceChildren(...parts);
    status.hidden = false;
  }

  if (location.protocol === "file:") {
    const command = element("code", "python3 -m http.server 8765 --bind 127.0.0.1");
    const address = element("a", "http://127.0.0.1:8765/");
    address.href = address.textContent;
    showStatus("To preview the portfolio, run ", command, " in the portfolio folder and open ", address, ".");
    return null;
  }

  try {
    const response = await fetch("./portfolio.json");
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    render(data);
    document.querySelector("[data-portfolio-page]").hidden = false;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    return data;
  } catch (error) {
    showStatus("Could not load portfolio.json. Check that the file is next to index.html and contains valid JSON.");
    console.error("Could not load portfolio.json.", error);
    return null;
  }
})();
