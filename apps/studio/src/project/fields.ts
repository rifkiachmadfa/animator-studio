/** What the series bible form asks. Keys are section names of the `series` document. */
export type Field = [key: string, label: string, hint: string];

export const GROUPS: [title: string, fields: Field[]][] = [
  ['Dasar series', [
    ['genre', 'Genre dan subgenre', 'Horor psikologis, komedi keluarga, …'],
    ['mood', 'Nuansa dan emosi yang dikejar', 'Sunyi, mencekam, rasa tidak aman di rumah sendiri'],
    ['story', 'Premis series', 'Satu paragraf: apa yang berulang di tiap episode'],
    ['audience', 'Penonton dan bahasa', 'Usia, bahasa, seberapa santai bahasanya'],
    ['platform', 'Platform dan durasi episode', 'TikTok/Reels/Shorts, 45–60 detik'],
  ]],
  ['Narasi', [
    ['pov', 'Sudut pandang narator', 'Orang pertama (“aku”), orang ketiga, …'],
    ['narrator', 'Siapa naratornya dan bagaimana suaranya', 'Gender, usia, nada, tempo bicara'],
    ['dialogue', 'Cara dialog tokoh lain dibawakan', 'Dibacakan narator, atau suara terpisah'],
    ['structure', 'Struktur cerita tiap episode', 'Pembuka, eskalasi, titik balik, akhir'],
    ['pacing', 'Ritme dan jeda', 'Kapan diam, kapan cepat'],
    ['sampleNarration', 'Contoh narasi', 'Tempel satu naskah utuh sebagai acuan gaya'],
  ]],
  ['Visual', [
    ['visualStyle', 'Gaya visual', 'Pilih gambar, lalu tambahkan keterangan'],
    ['lineShading', 'Garis, bayangan, dan tekstur', 'Tanpa garis tepi, bayangan keras, grain halus'],
    ['lighting', 'Pencahayaan', 'Sumber cahaya, arah, seberapa gelap'],
    ['camera', 'Kamera dan komposisi', 'POV narator, close-up, zoom pelan'],
    ['animation', 'Gerak dan animasi', 'Seberapa banyak gerak, transisi yang disukai'],
    ['captionStyle', 'Gaya caption', 'Posisi, ukuran, warna, kata yang ditekankan'],
  ]],
  ['Suara', [
    ['ambience', 'Suara latar', 'Jam dinding, kipas, jangkrik'],
    ['music', 'Musik', 'Drone pelan, atau tanpa musik'],
    ['soundEffects', 'Sound effect penting', 'Langkah, gagang pintu, notifikasi'],
  ]],
  ['Catatan dan batasan', [
    ['mainCharacters', 'Catatan tambahan tentang tokoh', ''],
    ['locations', 'Catatan tambahan tentang lokasi', ''],
    ['recurringProps', 'Benda yang sering muncul', 'HP, kunci pintu, jam'],
    ['secrets', 'Yang harus disembunyikan dari penonton', 'Misteri yang tidak boleh terjawab atau ditampilkan'],
    ['donts', 'Yang tidak boleh ada', 'Darah, kekerasan, …'],
  ]],
];

/** Repeatable cards, stored as one section per card: `char1`, `loc1`, … */
export const CARDS = [
  { prefix: 'char', title: 'Tokoh', fields: ['Nama', 'Peran', 'Umur', 'Tampil di layar', 'Wajah dan tubuh', 'Pakaian', 'Ekspresi dan pose', 'Suara'] },
  { prefix: 'loc', title: 'Lokasi', fields: ['Nama', 'Gambaran ruangan', 'Waktu dan cahaya', 'Sudut pandang', 'Benda penting', 'Bagian yang bergerak'] },
];
export const MAX_CARDS = 8;

export type Card = Record<string, string>;

export const readCard = (text: string, fields: string[]): Card =>
  Object.fromEntries(fields.map((f) => [f, text.split('\n').find((l) => l.startsWith(`${f}: `))?.slice(f.length + 2) ?? '']));
export const writeCard = (card: Card, fields: string[]) =>
  fields.filter((f) => card[f]?.trim()).map((f) => `${f}: ${card[f]!.replace(/\n/g, ' ')}`).join('\n');
