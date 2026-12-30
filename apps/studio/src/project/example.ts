/** “Suara Mama”: taken from the owner's sample narration. Looks and sounds are suggestions to edit. */
import type { Card } from './fields.js';

const narration = `Barusan mamaku teriak dari kamar.
Dia nyuruh aku buat ngunci pintu depan.
Aku jawab, “Iya, Ma.”
Sambil jalan ke arah pintu, aku sempat ngelirik HP.
Ternyata udah jam satu malam.
Dan tiba-tiba aku inget sesuatu...
Aku lagi sendirian di rumah.
Bapak sama mama lagi pergi ke luar kota sejak kemarin.
Aku langsung berhenti.
Coba mikir, mungkin tadi aku salah dengar.
Tapi suara itu jelas banget.
Itu suara mama.
Aku mulai merinding.
Pelan-pelan, aku nengok ke arah kamar mama.
Terus dari dalam kamar, terdengar suara lagi.
“Nak... pintunya udah dikunci belum?”
Kali ini suaranya lebih pelan.
Tapi yang bikin aku takut...
Suara itu terdengar seperti sedang berdiri tepat di belakang pintu kamar.
Jadi suara siapa itu?`;

export const EXAMPLE: { name: string; answers: Record<string, string>; characters: Card[]; locations: Card[]; palette: string[] } = {
  name: 'Suara Mama',
  answers: {
    genre: 'Horor psikologis rumahan',
    mood: 'Sunyi dan mencekam; rasa tidak aman di rumah sendiri',
    story: 'Seorang anak yang sendirian di rumah pada malam hari mendengar suara orang yang dikenalnya, padahal orang itu sedang tidak ada.',
    audience: 'Remaja dan dewasa muda, bahasa Indonesia santai sehari-hari',
    platform: 'Video pendek tegak, sekitar 45–60 detik',
    pov: 'Orang pertama (“aku”), seolah baru saja terjadi',
    narrator: 'Anak muda; suara pelan, makin tertahan menjelang akhir',
    dialogue: 'Kalimat Mama diucapkan lembut dan dekat; harus terasa sama dengan suara Mama asli',
    structure: 'Kejadian biasa, detail jam, sadar sedang sendirian, ragu, suara terulang, akhiri dengan pertanyaan tanpa jawaban',
    pacing: 'Kalimat pendek satu per satu; jeda panjang sebelum “Aku lagi sendirian di rumah” dan sebelum suara kedua',
    sampleNarration: narration,
    lineShading: 'Bentuk sederhana, bayangan keras, sedikit grain',
    lighting: 'Rumah gelap; cahaya dari layar HP dan lampu kecil; celah pintu kamar hitam',
    camera: 'Dekat dengan sudut pandang narator; zoom pelan ke pintu kamar Mama',
    animation: 'Gerak minim dan pelan; hindari gerak mendadak',
    captionStyle: 'Caption pendek mengikuti narasi; dialog Mama diberi warna berbeda',
    ambience: 'Detak jam, dengung listrik, malam yang sepi',
    music: 'Drone sangat pelan, hilang saat suara Mama terdengar',
    soundEffects: 'Langkah kaki, langkah berhenti, detak jantung, derit pintu yang sangat halus',
    recurringProps: 'HP dengan jam 01.00, pintu depan beserta kuncinya, pintu kamar Mama',
    secrets: 'Wujud pemilik suara tidak pernah diperlihatkan',
    donts: 'Darah, sosok hantu yang jelas, jumpscare memekakkan',
  },
  characters: [
    { Nama: 'Aku', Peran: 'Narator', Umur: 'Sekitar 18 tahun', 'Tampil di layar': 'Sebagian: siluet, punggung, atau tangan memegang HP', 'Wajah dan tubuh': 'Kurus, rambut pendek', Pakaian: 'Kaus longgar dan celana pendek', 'Ekspresi dan pose': 'Tenang, ragu, takut; berjalan, berhenti, menoleh pelan', Suara: 'Pelan dan dekat' },
    { Nama: 'Mama (suara)', Peran: 'Sumber teror', Umur: '', 'Tampil di layar': 'Tidak pernah', 'Wajah dan tubuh': '', Pakaian: '', 'Ekspresi dan pose': '', Suara: 'Lembut, lalu makin pelan dan terlalu dekat' },
  ],
  locations: [
    { Nama: 'Ruang tengah menuju pintu depan', 'Gambaran ruangan': 'Rumah sederhana, lorong pendek', 'Waktu dan cahaya': 'Jam 01.00, hampir gelap', 'Sudut pandang': 'Dari belakang narator ke pintu depan', 'Benda penting': 'Pintu depan, kunci, saklar, jam dinding', 'Bagian yang bergerak': 'Kunci dan gagang pintu' },
    { Nama: 'Depan kamar Mama', 'Gambaran ruangan': 'Pintu kayu di ujung lorong', 'Waktu dan cahaya': 'Jam 01.00, celah pintu gelap', 'Sudut pandang': 'Dari lorong, menoleh ke pintu', 'Benda penting': 'Pintu kamar, gagang pintu', 'Bagian yang bergerak': 'Daun pintu terbuka sedikit' },
  ],
  palette: ['#0b0d14', '#1f2a3d', '#8fb3c9', '#c9a46a'],
};
