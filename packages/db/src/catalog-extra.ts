/**
 * Hand-entered movies, for releases Wikidata doesn't have yet (common for regional
 * films). This stands in for the admin "Add movie" screen until it exists.
 *
 * Source: Wikipedia "List of Telugu films of 2026" (checked 19 Dec 2026), plus news
 * listings for Vrushakarma and Idupu Kayitham. Runtime is unknown for these, so the
 * seed's default is used. Demo data: verify details before a real launch.
 */
export interface ExtraMovie {
  title: string;
  releaseDate: string; // YYYY-MM-DD
  languages: string[];
  genres?: string[];
  cast: string[];
  director?: string;
  durationMin?: number;
}

export const EXTRA_MOVIES: ExtraMovie[] = [
  { title: "Aakasamlo Oka Tara", releaseDate: "2026-11-20", languages: ["Telugu"], cast: ["Dulquer Salmaan", "Satvika Veeravalli", "Shruti Haasan"], director: "Pavan Sadineni" },
  { title: "Bhogi", releaseDate: "2026-11-27", languages: ["Telugu"], cast: ["Sharwanand", "Anupama Parameswaran", "Dimple Hayathi"], director: "Sampath Nandi" },
  { title: "Vrushakarma", releaseDate: "2026-12-04", languages: ["Telugu"], cast: ["Naga Chaitanya", "Meenakshi Chaudhary", "Jayaram"], director: "Karthik Varma Dandu" },
  { title: "Alias Rukmini", releaseDate: "2026-12-04", languages: ["Telugu"], cast: ["Nithiin", "Aafiya Sayed", "P. Sai Kumar"], director: "Murali Kanth Devasoth" },
  { title: "Idupu Kayitham", releaseDate: "2026-12-11", languages: ["Telugu"], genres: ["Romance", "Comedy", "Family"], cast: ["Priyadarshi Pulikonda", "Naga Durga"], director: "Vamsi Reddy Dondapati" },
  { title: "The Maze", releaseDate: "2026-12-18", languages: ["Telugu"], cast: ["Srikanth", "Hrithika Srinivas", "Kamal Kamaraju"], director: "Ravikiran Gadalay" },
  { title: "Dada", releaseDate: "2026-12-24", languages: ["Telugu"], cast: ["Nandamuri Balakrishna", "Manchu Manoj", "Kajal Aggarwal"], director: "Gopichand Malineni" },
  { title: "Reality", releaseDate: "2026-12-25", languages: ["Telugu"], cast: ["Kiran Abbavaram", "Devika Bhat", "P. Sai Kumar"], director: "Kiran Abbavaram" },
];
