(function () {
  "use strict";
  // 1. Scrape the page for the RYM session data
  let sessionUsername = null;
  let ulvToken = null;

  const scripts = document.querySelectorAll("script");
  try {
    for (const script of scripts) {
      if (script.textContent.includes("rym.session.init")) {
        const match = script.textContent.match(
          /rym\.session\.init\(\d+,\s*'([^']+)',\s*'([^']+)'/,
        );
        if (match) {
          sessionUsername = match[1];
          ulvToken = match[2];
          break;
        }
      }
    }
  } catch (err) {
    console.error("[RYM Quick Rate] Failed to parse session data", err);
  }

  // 2. Verify the user is on their own collection page
  const pathParts = window.location.pathname.split("/");
  const urlUsername = pathParts.length >= 3 ? pathParts[2] : null;

  if (urlUsername && sessionUsername && ulvToken) {
    if (urlUsername === sessionUsername) {
      console.log("[RYM Quick Rate] User verified. Activating quick ratings.");
      initializeQuickRate(ulvToken);
    } else {
      console.log(
        `[RYM Quick Rate] Viewing ${urlUsername}'s page, but logged in as ${sessionUsername}. Extension disabled.`,
      );
    }
  } else {
    console.log("[RYM Quick Rate] Could not find session data on this page.");
  }

  // 3. The main extension logic
  function initializeQuickRate(validToken) {
    const catalogRows = document.querySelectorAll(
      'tr[id^="page_catalog_item_"]',
    );

    catalogRows.forEach((row) => {
      const ratingCell = row.querySelector("td.or_q_rating_date_s");
      const albumLink = row.querySelector('a.album[title^="[Album"]');

      if (!ratingCell || !albumLink) return;

      // Extract the release ID from the album link
      const releaseIdMatch = albumLink.title.match(/\[Album(\d+)\]/);
      const releaseId = releaseIdMatch ? releaseIdMatch[1] : null;

      if (!releaseId) return;

      // Extract the current rating from the image alt text
      const starImg = ratingCell.querySelector('img[alt*="stars"]');
      let currentRating = 0.0;
      if (starImg) {
        currentRating = parseFloat(starImg.alt.replace(" stars", ""));
      }

      let currentM = Math.round(currentRating * 2);

      const widget = document.createElement("div");
      widget.className = "my_catalog_rating";

      const starsDiv = document.createElement("div");
      starsDiv.className = `rating_stars star-${currentM}m`;

      const loadingDiv = document.createElement("div");
      loadingDiv.className = "rating_loading";
      loadingDiv.textContent = "Saving...";

      const numDiv = document.createElement("div");
      numDiv.className = "rating_num";
      numDiv.textContent = currentRating.toFixed(1);

      widget.append(starsDiv, loadingDiv, numDiv);
      ratingCell.replaceChildren(widget);

      // Track mouse movement to slide the stars
      widget.addEventListener("mousemove", (e) => {
        const rect = starsDiv.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right) return;

        const offsetX = e.clientX - rect.left;

        const width = rect.width;
        let hoverRating = Math.ceil((offsetX / width) * 10) / 2;

        // Allow 0 stars if hovering over the extreme left edge (< 6px)
        if (offsetX <= 6) {
          hoverRating = 0.0;
        } else if (hoverRating < 0.5) {
          hoverRating = 0.5;
        }
        if (hoverRating > 5.0) hoverRating = 5.0;

        const hoverM = Math.round(hoverRating * 2);
        starsDiv.className = `rating_stars star-${hoverM}m`;
        numDiv.innerText = hoverRating.toFixed(1);
      });

      widget.addEventListener("mouseleave", () => {
        starsDiv.className = `rating_stars star-${currentM}m`;
        numDiv.innerText = currentRating.toFixed(1);
      });

      // Handle the click to save the rating to the server
      let isSaving = false;

      widget.addEventListener("click", async (e) => {
        if (isSaving) return; // ignore clicks while a save is in progress
        isSaving = true;

        const rect = starsDiv.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const width = rect.width;

        let newRating = Math.ceil((offsetX / width) * 10) / 2;
        if (offsetX <= 6) {
          newRating = 0.0;
        } else if (newRating < 0.5) {
          newRating = 0.5;
        }
        if (newRating > 5.0) newRating = 5.0;

        const newM = Math.round(newRating * 2);

        starsDiv.style.display = "none";
        numDiv.style.display = "none";
        loadingDiv.innerText = "Saving...";
        loadingDiv.style.display = "block";

        const formData = new FormData();
        formData.append("type", "l");
        formData.append("assoc_id", releaseId);
        formData.append("rating", newM.toString());
        formData.append("action", "CatalogSetRating");
        formData.append("rym_ajax_req", "1");
        formData.append("request_token", validToken);

        try {
          const res = await fetch(
            "https://rateyourmusic.com/httprequest/CatalogSetRating",
            { method: "POST", body: formData },
          );

          if (res.ok) {
            currentRating = newRating;
            currentM = newM;
            loadingDiv.innerText = "Saved!";
          } else {
            loadingDiv.innerText = "Failed";
          }
        } catch (err) {
          console.error("[RYM Quick Rate] Request failed", err);
          loadingDiv.innerText = "Error";
        } finally {
          setTimeout(() => {
            loadingDiv.style.display = "none";
            starsDiv.className = `rating_stars star-${currentM}m`;
            numDiv.innerText = currentRating.toFixed(1);
            starsDiv.style.display = "block";
            numDiv.style.display = "block";
            isSaving = false; // unlock only after UI settles
          }, 800);
        }
      });
    });
  }
})();
