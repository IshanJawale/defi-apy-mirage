# MASTER PROMPT: COMPLETE FRONTEND REDESIGN — FROM SCRATCH

You are acting as a **Principal Product Designer, Senior Frontend Architect, and Data Visualization Engineer**.

I want you to completely redesign and rebuild the frontend of this application.

This is NOT a request to polish the existing UI.

This is NOT a request to change the colour scheme, adjust some padding, round the corners of cards, or rearrange a few components.

I want a **complete visual and structural transformation of the application**, resulting in a polished, sophisticated, production-quality product that looks like it was designed by an experienced product design team.

The current frontend looks generic and AI-generated. I want to get away from the typical AI-generated dashboard aesthetic.

You have creative freedom over the design, layout, component hierarchy, typography, spacing, navigation, visualisations, and interactions.

However, you MUST preserve the underlying application functionality, business logic, APIs, data pipelines, and existing capabilities.

---

# 1. FIRST: UNDERSTAND THE EXISTING APPLICATION

Before writing any code:

1. Explore the entire project structure.
2. Identify the frontend framework, component architecture, styling system, routing, state management, and dependencies.
3. Understand the purpose of the application and its primary user workflows.
4. Identify every existing page, major component, graph, chart, interaction, and feature.
5. Understand how data flows from the backend/API to the frontend.
6. Identify existing visualisation libraries and determine whether they are suitable.
7. Identify components that can be reused at the functional level and components that should be completely redesigned.

Do not start by editing the existing CSS.

First understand what the application is supposed to do.

Then create a redesign plan that includes:
- New information architecture.
- New page and navigation structure.
- New visual design language.
- Component hierarchy.
- Data visualisation strategy.
- Responsive layout strategy.
- Implementation sequence.

Once the plan is established, IMPLEMENT IT.

Do not stop after providing recommendations or mockups.

---

# 2. NON-NEGOTIABLE DESIGN DIRECTION

The new interface should feel like a carefully designed premium software product.

Design inspiration:

- Modern editorial design.
- Sophisticated data-intensive applications.
- High-quality analytical software.
- Minimalist Swiss-inspired typography and layouts.
- Contemporary interpretations of traditional Indian colour palettes.
- Beautifully composed scientific and analytical visualisations.

The reference image I have provided is a framed Indian folk-art painting featuring a peacock.

Use its COLOUR LANGUAGE as the foundation of the application's visual identity.

Do not reproduce the painting literally. Do not introduce peacocks, feathers, decorative folk-art illustrations, or unrelated ornaments into the interface.

Instead, extract its visual characteristics and translate them into a professional digital product.

## Colour palette

Use these colours as the foundation:

- Deep teal: #174D56
- Dusty pink: #D985A2
- Coral: #E97970
- Mustard yellow: #F1D56D
- Sage green: #79B58D
- Warm cream: #F5F1E8

Additional supporting colours:
- Dark teal: #103A42
- Muted teal: #42747A
- Soft off-white: #FBFAF6
- Neutral grey: #858782
- Subtle border: #DEDCD3

### Colour application rules

- Use warm cream or off-white for primary light surfaces.
- Use deep teal for the primary brand identity, navigation accents, selected states, and important visual elements.
- Use coral and dusty pink for selected data series and important highlights.
- Use mustard yellow for secondary highlights and emphasis.
- Use sage green for positive trends and another distinct data series.
- Use neutral tones for supporting information.

The palette should feel cohesive, sophisticated, and intentional.

Do not turn every component into a colourful component.

Do not create a rainbow dashboard.

Use colour to communicate hierarchy and meaning.

The interface should look beautiful even when viewed in grayscale because its layout and typography should provide strong visual hierarchy.

---

# 3. COMPLETELY RECONSIDER THE INFORMATION ARCHITECTURE

Do not blindly retain the existing layout.

Evaluate whether the current navigation, page structure, content hierarchy, and component arrangement make sense.

You may reorganise the application completely.

Think about:

- What should the user see first?
- What is the most important information?
- Which visualisations deserve the most screen space?
- Which information is secondary?
- What should be grouped together?
- What should be available through progressive disclosure?
- Which interactions should be immediately accessible?

Create a coherent application rather than a collection of unrelated cards.

The application should have a clear visual hierarchy:

1. Primary purpose and most important information.
2. Main analytical visualisation or interaction.
3. Supporting charts and metrics.
4. Detailed information and secondary controls.

Use a well-designed navigation system appropriate to the application's functionality.

Avoid unnecessary navigation items, excessive sidebars, and duplicated information.

---

# 4. TYPOGRAPHY AND SPACING

Typography is extremely important.

Avoid the default-looking AI-generated interface with everything using the same font size and weight.

Establish a deliberate typography system.

Use an appropriate combination of:
- A sophisticated sans-serif typeface for the interface.
- Strong, readable headings.
- Clear section titles.
- Smaller but legible supporting labels.
- Tabular numerals for numerical metrics.
- Consistent font weights.

You may use fonts such as Inter, Geist, Manrope, or another suitable typeface.

Establish a consistent spacing scale.

Use whitespace to separate different information groups.

Avoid:
- Excessively dense layouts.
- Random padding values.
- Inconsistent margins.
- Tiny text.
- Unnecessary decorative elements.
- Oversized headings that waste screen space.

Every element should have a reason to occupy its space.

---

# 5. DATA VISUALISATION IS A MAJOR PRIORITY

This application contains analytical visualisations.

I want the charts and graphs to be genuinely excellent.

Do not treat visualisations as secondary decorative elements.

They are central parts of the product.

## 5.1 Standard 2D charts

Design beautiful, readable, interactive charts.

Use the most appropriate chart type for the underlying data:

- Line charts for trends and changes over time.
- Bar charts for categorical comparisons.
- Grouped or stacked bars when comparisons require them.
- Scatter plots for relationships between variables.
- Histograms for distributions.
- Heatmaps for matrix-like information.
- Box plots for statistical distributions.
- Area charts when showing cumulative or compositional trends.

Do not use a chart type simply because it looks visually impressive.

The representation must accurately communicate the underlying data.

## 5.2 Chart readability requirements

This is particularly important.

Every chart must have:

- Clearly readable axis labels.
- Appropriate tick spacing.
- Legible numerical values.
- Properly formatted units.
- Meaningful chart titles.
- Clear legends.
- Sufficient contrast.
- Subtle and unobtrusive grid lines.
- Proper margins.
- Appropriate scaling.
- Useful tooltips.

Never allow:
- Axis labels to overlap.
- Legends to obscure data.
- Text to become unreadable.
- Data points to become indistinguishable.
- Charts to be unnecessarily compressed.
- Excessive grid lines.
- Misleading axis scaling.
- Unnecessary 3D effects on standard charts.

Charts should remain readable at normal desktop viewing distances.

Tooltips should display precise values and relevant contextual information.

Use meaningful colours from the provided palette, maintaining consistent colour assignments across the entire application.

## 5.3 3D GRAPH — IMPORTANT

The existing 3D graph or 3D visualisation is an important feature.

Preserve its underlying functionality, but completely redesign its presentation.

I want a sophisticated, high-quality 3D visualisation that feels like a professional scientific or analytical application.

Requirements:

- Smooth and responsive 3D rendering.
- Proper depth perception.
- Clear coordinate axes.
- Readable axis labels.
- Meaningful colour mapping.
- Appropriate lighting and shading.
- Carefully controlled grid lines.
- Interactive rotation.
- Zoom and pan.
- Useful hover information.
- Clear data point or surface representation.
- Appropriate camera positioning.
- A visually balanced aspect ratio.

The 3D graph must have enough space to be properly explored.

Do not squeeze it into a tiny dashboard card.

Provide useful interaction controls where relevant:
- Reset camera.
- Zoom controls.
- Rotate.
- Toggle layers or data series.
- Change viewing angle.
- Fullscreen mode, if appropriate.

Use the existing visualisation library if it can achieve this quality.

Otherwise, evaluate appropriate alternatives such as Plotly, Three.js, React Three Fiber, or another suitable library.

Do not introduce a heavy dependency without justification.

Most importantly, preserve the actual data and mathematical meaning of the existing 3D visualisation.

Do not fabricate data to make the visualisation look impressive.

---

# 6. DESIGN A COHESIVE VISUALISATION SYSTEM

All charts should look like they belong to the same application.

Create reusable chart components and establish consistent visualisation conventions.

Define:
- Shared colour tokens.
- Typography for axes and labels.
- Grid-line styles.
- Tooltip styles.
- Legend styles.
- Chart margins.
- Interaction conventions.
- Number formatting.
- Animation behaviour.

Charts should have consistent styling while retaining the visual characteristics appropriate to their individual chart types.

Create reusable components instead of independently styling every chart.

If the application uses multiple visualisation libraries, avoid unnecessary visual inconsistency between them.

---

# 7. COMPONENT DESIGN AND SOFTWARE ENGINEERING

I do not want a beautiful frontend that is poorly engineered.

Follow proper software engineering principles.

## Architecture

- Use a modular component architecture.
- Keep components small and focused.
- Separate business logic from presentation.
- Avoid enormous components containing the entire application.
- Create reusable design-system components.
- Maintain clear separation of concerns.
- Use appropriate hooks and utilities.
- Keep API/data-fetching logic separate from visual components.
- Avoid duplicated code.
- Use meaningful names.
- Maintain strong TypeScript types if the project uses TypeScript.

## Design system

Create a consistent design system containing:

- Colour tokens.
- Typography tokens.
- Spacing tokens.
- Border and radius tokens.
- Shadows.
- Button variants.
- Input styles.
- Navigation components.
- Card and panel components.
- Modal and dialog components.
- Tooltip components.
- Chart components.
- Loading states.
- Empty states.
- Error states.

Do not create a separate styling approach for every page.

## Maintainability

- Avoid unnecessary dependencies.
- Avoid unnecessary abstractions.
- Avoid giant CSS files.
- Avoid inline styling everywhere.
- Avoid hardcoded repeated values.
- Avoid arbitrary magic numbers.
- Avoid duplicated components.
- Preserve existing integrations.
- Follow the existing project's conventions when they are sensible.

The code should be easy for another developer to understand and extend.

---

# 8. AVOID GENERIC AI-GENERATED DESIGN

This section is particularly important.

I explicitly DO NOT want the typical AI-generated dashboard aesthetic.

Avoid these design patterns unless there is a genuine functional reason:

- A grid of identical rounded cards.
- Excessive glassmorphism.
- Excessive gradients.
- Random decorative blobs.
- Purple and blue gradient backgrounds.
- Oversized rounded corners everywhere.
- Every section enclosed inside a card.
- Generic dashboard templates.
- Unnecessary icons next to every heading.
- Random glowing effects.
- Excessive shadows.
- Huge empty hero sections.
- Fake metrics.
- Fake activity feeds.
- Decorative charts with meaningless data.
- Excessive animations.
- Repeated pill-shaped containers.
- Inconsistent component styling.

Do not simply reproduce a typical SaaS dashboard template.

Think like a designer creating a distinctive product with its own identity.

Use a mixture of open layouts, carefully structured panels, typography, whitespace, dividers, and purposeful surfaces.

Not every section needs a card.

The design should be recognisable and memorable without sacrificing usability.

---

# 9. INTERACTIONS AND MICRO-INTERACTIONS

The application should feel responsive and polished.

Implement meaningful interactions:

- Smooth navigation transitions.
- Clear hover states.
- Active and selected states.
- Interactive chart tooltips.
- Proper dropdown behaviour.
- Functional filters.
- Functional controls.
- Loading indicators.
- Appropriate transition animations.
- Useful empty states.
- Error handling.

Animations should be subtle and purposeful.

Do not animate everything.

Respect reduced-motion preferences.

Every visible button and control must actually work.

Do not create decorative controls that look interactive but do nothing.

---

# 10. RESPONSIVE DESIGN

Design for different screen sizes.

At a minimum:
- Desktop.
- Laptop.
- Tablet.
- Mobile.

Do not simply shrink the desktop interface on mobile.

Reconsider the layout for smaller screens.

Charts must remain readable.

The 3D visualisation should remain usable.

Navigation should adapt appropriately.

Avoid horizontal overflow, overlapping labels, clipped controls, and unreadable typography.

---

# 11. PERFORMANCE AND RELIABILITY

The application must remain performant.

Pay attention to:

- Unnecessary component re-renders.
- Expensive chart rendering.
- Large datasets.
- 3D rendering performance.
- Lazy loading where appropriate.
- Efficient state management.
- Proper cleanup of event listeners.
- Memory leaks.
- Responsive interactions.

Do not sacrifice performance for visual effects.

Do not unnecessarily reload the entire page when changing filters or interacting with visualisations.

---

# 12. IMPLEMENTATION PROCESS

Follow this process.

### Phase 1 — Audit

Understand the current codebase and functionality.

Identify the existing pages, components, APIs, data structures, and visualisations.

### Phase 2 — Redesign

Establish the new visual direction, information architecture, design system, and component hierarchy.

Do not limit yourself to the current layout.

### Phase 3 — Rebuild

Implement the redesigned frontend.

Replace old layouts and components where necessary.

Do not merely apply a new theme to existing components.

Rebuild the page structure if that is what produces the better result.

Preserve all important application functionality.

### Phase 4 — Visualisation engineering

Implement the improved 2D charts and redesigned 3D visualisation.

Verify labels, scales, legends, tooltips, responsiveness, and interactions.

### Phase 5 — Quality assurance

Run the application.

Inspect every page.

Test all important interactions.

Check for:
- Broken functionality.
- Console errors.
- Type errors.
- Layout problems.
- Inconsistent spacing.
- Unreadable charts.
- Mobile responsiveness issues.
- Missing states.
- Broken API integrations.

Fix problems instead of merely documenting them.

### Phase 6 — Final visual polish

Review the entire application as a senior product designer.

Ask yourself:

- Does this look like a professionally designed product?
- Is the information hierarchy clear?
- Are the graphs genuinely readable?
- Does the 3D visualisation look intentional and polished?
- Is the colour palette used consistently?
- Are there any remaining generic AI-generated design patterns?
- Does each page have a coherent visual identity?
- Is the interface easy to use?

If the answer to any of these questions is no, improve it.

---

# 13. CRITICAL FINAL INSTRUCTIONS

1. This is a COMPLETE FRONTEND REDESIGN, not a minor UI improvement.
2. Do not preserve the existing visual layout simply because it already exists.
3. Do not just change the CSS variables or colour palette.
4. Do not add more cards to make the interface look modern.
5. Reconsider the entire visual hierarchy and page composition.
6. Preserve the underlying application functionality and actual data.
7. Prioritise graph readability and the quality of the 3D visualisation.
8. Follow clean software architecture and maintainable coding practices.
9. Make actual code changes. Do not stop at a design proposal.
10. Do not leave placeholder components or non-functional interactions.

**You have creative freedom to make substantial design decisions. I would rather have a completely different, exceptionally well-designed interface than a slightly improved version of the current one.**

The final result should feel like a thoughtfully designed, premium analytical software product — distinctive, elegant, highly usable, technically sound, and visually memorable.

Do not settle for something that merely looks like an AI-generated 