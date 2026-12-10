import { zipStored } from "./zip.js";

const mime = "application/vnd.adobe.indesign-idml-package";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const namespace = 'xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="20.0"';
const identity = "1 0 0 1 0 0";
const noStyle = "$ID/[None]";
const mm = value => Math.round(value * 72000 / 25.4) / 1000;

// Page size, table proportions, type, and swatches follow canva.css.
const pageWidth = mm(148);
const pageHeight = mm(210);
const margin = mm(9);
const contentWidth = pageWidth - 2 * margin;
const contentHeight = pageHeight - 2 * margin;
const padding = mm(2);
const badgeSize = mm(7);
const rankSize = mm(6);
const tableGap = mm(3.5);
const categoryWidth = contentWidth * .34;
const nameWidth = contentWidth * .50;
const rankCenter = contentWidth * .92;
const titleIndent = badgeSize + mm(2.5);
const faces = {
  "Nunito Sans": { Regular: "NunitoSans-Regular", Bold: "NunitoSans-Bold" },
  "Work Sans": { SemiBold: "WorkSansRoman-SemiBold" },
};
const swatches = {
  Ink: "36 34 38",
  Red: "189 37 24",
  Rule: "238 237 238",
  "Rank outline": "157 155 158",
  Gold: "240 194 75",
  "Gold outline": "203 162 51",
  Silver: "211 214 219",
  "Silver outline": "169 173 180",
  Bronze: "213 149 99",
  "Bronze outline": "185 117 69",
};
const medals = { 1: "Gold", 2: "Silver", 3: "Bronze" };

function escapeXml(value) {
  return String(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function part(type, body = "") {
  return `${xml}\n<idPkg:${type} ${namespace}>${body}</idPkg:${type}>`;
}

function paragraph(style, text) {
  return `<ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/${style}">
    <CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><Content>${escapeXml(text)}</Content></CharacterStyleRange>
  </ParagraphStyleRange>`;
}

function paragraphStyle(name, size, leading, { family = "Nunito Sans", face = "Regular", center = false, color = "Ink" } = {}) {
  return `<ParagraphStyle Self="ParagraphStyle/${name}" Name="${name}" PointSize="${size}"
      FontStyle="${face}" FillColor="Color/${color}" Hyphenation="false"
      Justification="${center ? "CenterAlign" : "LeftAlign"}">
    <Properties><AppliedFont type="string">${family}</AppliedFont><Leading type="unit">${leading}</Leading></Properties>
  </ParagraphStyle>`;
}

function paginate(tournaments, measure) {
  function lines(text, width, font) {
    measure.font = font;
    let line = "";
    let count = 1;
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure.measureText(next).width > width) {
        count++;
        line = word;
      } else {
        line = next;
      }
    }
    return count;
  }

  const pages = [];
  let page = [];
  let used = 0;
  for (const tournament of tournaments) {
    const titleWidth = contentWidth - 2 * padding - (tournament.date ? titleIndent : 0);
    const titleLines = lines(tournament.title, titleWidth * .93, "600 9px Arial");
    const headerHeight = Math.max(tournament.date ? badgeSize : 0, titleLines * 10.4) + mm(3) + 1;
    let table;
    for (const entry of tournament.entries) {
      const rowLines = Math.max(
        lines(entry.category, (categoryWidth - 2 * padding) * .93, "7.5px Arial"),
        lines(entry.name, (nameWidth - 2 * padding) * .93, "7.5px Arial"),
      );
      const height = Math.max(rankSize + 1.5, rowLines * 9.75) + mm(1) + .75;
      const overhead = headerHeight + tableGap;
      if (page.length && used + height + (table ? 0 : overhead) > contentHeight) {
        pages.push(page);
        page = [];
        used = 0;
        table = undefined;
      }
      if (!table) {
        table = { tournament, headerHeight, rows: [] };
        page.push(table);
        used += overhead;
      }
      table.rows.push({ entry, height });
      used += height;
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

function pathGeometry(points) {
  return `<Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>
    ${points.map(([anchor, left = anchor, right = anchor]) =>
      `<PathPointType Anchor="${anchor}" LeftDirection="${left}" RightDirection="${right}"/>`).join("")}
  </PathPointArray></GeometryPathType></PathGeometry></Properties>`;
}

function rectangle(width, height) {
  return pathGeometry([["0 0"], [`0 ${height}`], [`${width} ${height}`], [`${width} 0`]]);
}

function circle(size) {
  const radius = size / 2;
  // Cubic Bézier handles approximate the four quarters of a circle.
  const handle = radius * 0.55228475;
  const near = radius - handle;
  const far = radius + handle;
  return pathGeometry([
    [`${radius} 0`, `${far} 0`, `${near} 0`],
    [`0 ${radius}`, `0 ${near}`, `0 ${far}`],
    [`${radius} ${size}`, `${near} ${size}`, `${far} ${size}`],
    [`${size} ${radius}`, `${size} ${far}`, `${size} ${near}`],
  ]);
}

export function createIdml(tournaments, filename) {
  const pages = paginate(tournaments, document.createElement("canvas").getContext("2d"));
  const files = new Map([["mimetype", mime]]);
  const stories = [];
  const references = [];
  const layer = "u1";
  const master = "u2";
  let serial = 3;
  const nextId = () => `u${(serial++).toString(16)}`;

  function addPart(type, path, body) {
    files.set(path, part(type, body));
    return `<idPkg:${type} src="${path}"/>`;
  }

  function story(body) {
    const id = nextId();
    stories.push(id);
    references.push(addPart("Story", `Stories/Story_${id}.xml`, `<Story Self="${id}">${body}</Story>`));
    return id;
  }

  function item(x = 0, y = 0) {
    return `Self="${nextId()}" ItemLayer="${layer}" AppliedObjectStyle="ObjectStyle/${noStyle}"
      ItemTransform="1 0 0 1 ${x} ${y}"`;
  }

  function label(value, style, width, height, x = 0, y = 0) {
    const id = story(paragraph(style, value));
    return `<TextFrame ${item(x, y)} ParentStory="${id}" PreviousTextFrame="n" NextTextFrame="n"
        ContentType="TextType" FillColor="Swatch/None" StrokeColor="Swatch/None" StrokeWeight="0">
      ${rectangle(width, height)}
      <TextFramePreference FirstBaselineOffset="CapHeight" VerticalJustification="CenterAlign">
        <Properties><InsetSpacing type="unit">0</InsetSpacing></Properties>
      </TextFramePreference>
    </TextFrame>`;
  }

  function shape(type, geometry, fill, { stroke = "Swatch/None", weight = 0, corners = "", y = 0 } = {}) {
    return `<${type} ${item(0, y)} ContentType="Unassigned" FillColor="${fill}"
        StrokeColor="${stroke}" StrokeWeight="${weight}" ${corners}>${geometry}</${type}>`;
  }

  function group(body, x, y, name) {
    return `<Group ${item(x, y)} Name="${escapeXml(name)}">${body}</Group>`;
  }

  function rank(place, rowHeight) {
    const medal = medals[place];
    const fill = medal ? `Color/${medal}` : "Color/Paper";
    const stroke = medal ? `Color/${medal} outline` : "Color/Rank outline";
    const oval = shape("Oval", circle(rankSize), fill, { stroke, weight: .75 });
    const number = label(place ?? "–", "Rang", rankSize, rankSize);
    return group(oval + number, rankCenter - rankSize / 2, (rowHeight - rankSize) / 2, "Rang");
  }

  function calendar({ month, day, label: date }, headerHeight) {
    const bandHeight = mm(2.4);
    const corner = ["TopLeft", "TopRight", "BottomLeft", "BottomRight"].map(side =>
      `${side}CornerOption="RoundedCorner" ${side}CornerRadius="${mm(.65)}"`);
    const background = shape("Rectangle", rectangle(badgeSize, badgeSize), "Color/Paper", {
      stroke: "Color/Red", weight: .75, corners: corner.join(" "),
    });
    const band = shape("Rectangle", rectangle(badgeSize, bandHeight), "Color/Red", { corners: corner.slice(0, 2).join(" ") });
    const monthText = label(month, "Monat", badgeSize, bandHeight);
    const dayText = label(day, "Tag", badgeSize, badgeSize - bandHeight, 0, bandHeight);
    return group(background + band + monthText + dayText, padding, (headerHeight - badgeSize) / 2, date);
  }

  function rule(height) {
    return shape("Rectangle", rectangle(contentWidth, .75), "Color/Rule", { y: height - .75 });
  }

  function tournamentGroup({ tournament, headerHeight, rows }, top) {
    const titleX = padding + (tournament.date ? titleIndent : 0);
    const title = label(tournament.title, "Turnier", contentWidth - titleX - padding, headerHeight, titleX);
    const date = tournament.date ? calendar(tournament.date, headerHeight) : "";
    const header = group(date + title + rule(headerHeight), 0, 0, "Turnier");
    let y = headerHeight;
    const body = rows.map(({ entry, height }) => {
      const category = label(entry.category, "Ergebnis", categoryWidth - 2 * padding, height, padding);
      const name = label(entry.name, "Ergebnis", nameWidth - 2 * padding, height, categoryWidth + padding);
      const row = group(category + name + rank(entry.place, height) + rule(height), 0, y, entry.name);
      y += height;
      return row;
    }).join("");
    return { layout: group(header + body, margin, top, tournament.title), height: y };
  }

  const bounds = `0 0 ${pageHeight} ${pageWidth}`;
  function page(id, name, masterId) {
    return `<Page Self="${id}" Name="${name}" AppliedMaster="${masterId}" ItemTransform="${identity}"
        GeometricBounds="${bounds}" MasterPageTransform="${identity}">
      <MarginPreference ColumnCount="1" Top="${margin}" Bottom="${margin}" Left="${margin}" Right="${margin}"/>
    </Page>`;
  }

  files.set("META-INF/container.xml", `${xml}
    <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles><rootfile full-path="designmap.xml" media-type="text/xml"/></rootfiles>
    </container>`);
  const graphic = addPart("Graphic", "Resources/Graphic.xml", `
    <Color Self="Color/Black" Name="Black" Model="Process" Space="CMYK" ColorValue="0 0 0 100" ColorOverride="Specialblack"/>
    <Color Self="Color/Paper" Name="Paper" Model="Process" Space="CMYK" ColorValue="0 0 0 0" ColorOverride="Specialpaper"/>
    ${Object.entries(swatches).map(([name, value]) =>
      `<Color Self="Color/${name}" Name="${name}" Model="Process" Space="RGB" ColorValue="${value}"/>`).join("")}`);
  const fonts = addPart("Fonts", "Resources/Fonts.xml", Object.entries(faces).map(([family, styles]) =>
    `<FontFamily Self="FontFamily/${family}" Name="${family}">
      ${Object.entries(styles).map(([face, postscript]) =>
        `<Font Self="Font/${postscript}" FontFamily="${family}" Name="${family} ${face}"
            PostScriptName="${postscript}" Status="Installed" FontStyleName="${face}" FontType="OpenTypeTT"/>`).join("")}
    </FontFamily>`).join(""));
  const styles = addPart("Styles", "Resources/Styles.xml", `
    <RootCharacterStyleGroup Self="${nextId()}"><CharacterStyle Self="CharacterStyle/$ID/[No character style]" Name="$ID/[No character style]"/></RootCharacterStyleGroup>
    <RootParagraphStyleGroup Self="${nextId()}">
      <ParagraphStyle Self="ParagraphStyle/$ID/[No paragraph style]" Name="$ID/[No paragraph style]"/>
      ${paragraphStyle("Ergebnis", 7.5, 9.75)}
      ${paragraphStyle("Turnier", 9, 10.4, { family: "Work Sans", face: "SemiBold" })}
      ${paragraphStyle("Rang", 8, 8, { face: "Bold", center: true })}
      ${paragraphStyle("Monat", 5, 5, { face: "Bold", center: true, color: "Paper" })}
      ${paragraphStyle("Tag", 7.5, 7.5, { center: true })}
    </RootParagraphStyleGroup>
    <RootObjectStyleGroup Self="${nextId()}"><ObjectStyle Self="ObjectStyle/${noStyle}" Name="${noStyle}"/></RootObjectStyleGroup>`);
  const preferences = addPart("Preferences", "Resources/Preferences.xml", `
    <DocumentPreference PageWidth="${pageWidth}" PageHeight="${pageHeight}" PagesPerDocument="${pages.length}" FacingPages="false"/>
    <TextPreference UseOpticalSize="false"/>`);
  const tags = addPart("Tags", "XML/Tags.xml", "");
  const masterSpread = addPart("MasterSpread", `MasterSpreads/MasterSpread_${master}.xml`, `
    <MasterSpread Self="${master}" Name="A-A5" NamePrefix="A" BaseName="A5" PageCount="1" ItemTransform="${identity}">
      ${page(nextId(), "A", "n")}
    </MasterSpread>`);
  const spreads = pages.map((tables, index) => {
    const id = nextId();
    let y = margin;
    const layout = tables.map(tournament => {
      const section = tournamentGroup(tournament, y);
      y += section.height + tableGap;
      return section.layout;
    }).join("");
    return addPart("Spread", `Spreads/Spread_${id}.xml`, `
      <Spread Self="${id}" PageCount="1" BindingLocation="0" ItemTransform="${identity}">
        ${page(nextId(), index + 1, master)}
        ${layout}
      </Spread>`);
  });
  const backing = addPart("BackingStory", "XML/BackingStory.xml", `<XmlStory Self="${nextId()}"/>`);
  const mapping = addPart("Mapping", "XML/Mapping.xml", "");
  files.set("designmap.xml", `${xml}
    <?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="20.0(32)"?>
    <Document ${namespace} Self="d" StoryList="${stories.join(" ")}" Name="${escapeXml(filename)}.indd">
      ${graphic}${fonts}${styles}${preferences}${tags}
      <Layer Self="${layer}" Name="Turnierergebnisse" Visible="true" Locked="false" Printable="true"/>
      ${masterSpread}${spreads.join("")}${backing}${references.join("")}${mapping}
    </Document>`);
  return zipStored(files, mime);
}
