export const collection =
  "InternationalArchitecturalConservationResearchAndDocumentationWorkingGroup";
export const identifier =
  "HistoricBuildingsConservationAndRestorationFieldSurveyPhotographicInventory";
export const chapter = "Appendix IV — " + identifier;
export const filename = identifier + "_RevisedEdition_2026-11-30.md";
export const author =
  "Aleksandra Wiśniewska-Kowalczyk, Đặng Thị Ngọc Hân & 王秀英";
export const manuscript = [
  "# Field notes",
  ...Array.from(
    { length: 36 },
    (_, i) => "Survey " + (i + 1) + ". Observations on the original stonework.",
  ),
  "## " + chapter,
  "Archive reference: " + identifier,
].join("\n\n");
