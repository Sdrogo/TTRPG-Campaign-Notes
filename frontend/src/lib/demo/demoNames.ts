import type { NameCultureId } from '../../types/nameGenerator';

/** Eight names of one script: first names and full names, female and male. */
export interface DemoNameSample {
  female: string[];
  male: string[];
  fullFemale: string[];
  fullMale: string[];
}

/**
 * The Demo's fixed names per culture (ticket #494, AC10), drawn once from the
 * backend's generator (`app/domain/name_generator.py`, Faker, seed 494) so the
 * Demo answers `GET .../name-generator` with no request. `names` is in Latin
 * letters where a culture has them (Korean and Arabic: their script);
 * `original` is the other script of Japanese, Chinese, Russian and Greek.
 */
export const DEMO_NAMES: Record<NameCultureId, { names: DemoNameSample; original?: DemoNameSample }> = {
  american: {
    names: {
      female: ["Lori", "Melissa", "Mallory", "Sonya", "Alicia", "Veronica", "Maria", "Denise"],
      male: ["Donald", "James", "Scott", "Curtis", "Joseph", "Joe", "Jamie", "Jacob"],
      fullFemale: ["Jacqueline Moore", "Lisa Proctor", "Taylor Rowe", "Mindy Potts", "Brittany Cook", "Janet Brock", "Kaitlyn Baker", "Kristen Lucas"],
      fullMale: ["Jeffrey Adams", "Jason Mcbride", "Johnny Newman", "Wayne Garcia", "Gregory Parks", "Brandon Edwards", "Michael Lee", "Steven Wells"],
    },
  },
  british: {
    names: {
      female: ["Aimee", "Hilary", "Beth", "Ellie", "Sharon", "Julie", "Laura", "Sian"],
      male: ["Shane", "Ashley", "Charlie", "Dominic", "Russell", "Oliver", "Dennis", "Joe"],
      fullFemale: ["Gail Simmons", "Brenda Murphy", "Nicole Green", "Sheila Jones", "Alice Nash", "Dorothy Carter", "Linda Russell", "Sara Harding"],
      fullMale: ["Martin Morley", "Karl Wright", "Duncan Jones", "Wayne Cox", "Damien Willis", "Gerald Barber", "Samuel Burton", "Cameron Hughes"],
    },
  },
  italian: {
    names: {
      female: ["Sandra", "Roberta", "Tiziana", "Serena", "Cristina", "Alessia", "Allegra", "Simonetta"],
      male: ["Sante", "Guglielmo", "Raffaello", "Guido", "Panfilo", "Piergiorgio", "Galasso", "Pier"],
      fullFemale: ["Livia Pezzali", "Victoria Ughi", "Marina Savorgnan", "Loredana Burcardo", "Marina Pacelli", "Melania Palazzo", "Filippa Cossiga", "Rossana Anguillara"],
      fullMale: ["Maurilio Valentino", "Elladio Correr", "Telemaco Monte", "Orazio Storladi", "Sabatino Iadanza", "Raimondo Lupo", "Graziano Brugnaro", "Piero Sonnino"],
    },
  },
  german: {
    names: {
      female: ["Luzie", "Lilli", "Marlies", "Saskia", "Maike", "Rosi", "Suzanne", "Carina"],
      male: ["Alberto", "Alessandro", "Tibor", "Marius", "Ilhan", "Fred", "Heinz-Josef", "Frederik"],
      fullFemale: ["Viviane Kreusel", "Henny Gute", "Hella Kruschwitz", "Margarete Kruschwitz", "Michelle Reinhardt", "Irina Mies", "Türkan Kusch", "Antoinette Mies"],
      fullMale: ["Torsten Koch", "Imre Köhler", "Erol Fliegner", "Wolfram Scholtz", "Rainer Austermühle", "Reimer Keudel", "Oswin Reising", "Wilhelm Etzold"],
    },
  },
  spanish: {
    names: {
      female: ["Maura", "María", "Noemí", "Silvia", "Mercedes", "Sabina", "Verónica", "Brígida"],
      male: ["Agapito", "Albert", "Vicente", "Modesto", "Jose", "Emigdio", "Isaías", "Emiliano"],
      fullFemale: ["Georgina Reig Folch", "Griselda Puente Puig", "Oriana Seco Segura", "Águeda Quintana Bou", "Jimena Pedro Toro", "Florencia Herranz Correa", "María Ángeles Alcolea Olivé", "Palmira Chaparro Coronado"],
      fullMale: ["Josep Méndez Piñeiro", "Manolo Trujillo Soto", "Rodolfo Jódar Ródenas", "Ernesto Leon Bonilla", "Hugo Toledo Uribe", "Mohamed Tenorio Cabo", "Silvestre Ojeda Boix", "Valerio Millán Bermudez"],
    },
  },
  french: {
    names: {
      female: ["Clémence", "Agnès", "Alexandrie", "Valentine", "Laure", "Renée", "Nathalie", "Olivie"],
      male: ["Eugène", "Lucas", "Louis", "Victor", "René", "Michel", "Luc", "Benjamin"],
      fullFemale: ["Suzanne Tessier", "Véronique Guichard", "Isabelle Brunet", "Agathe Becker", "Marine Mace", "Christine Brunet", "Zoé Le Roux", "Monique Maury"],
      fullMale: ["Patrick Georges", "Gilles Rousset", "Robert Grenier", "Tristan Navarro", "Guy Royer", "Benjamin Humbert", "Thibaut Leduc", "Paul Imbert"],
    },
  },
  dutch: {
    names: {
      female: ["Maaike", "Lola", "Mette", "Rosalie", "Madelief", "Renske", "Sophia", "Dewi"],
      male: ["Alex", "Ali", "Zakaria", "Tim", "Mustafa", "Leon", "Ibrahim", "Kay"],
      fullFemale: ["Fenna de Pauw", "Jente Mansvelt", "Jennifer de Strigter", "Maria de Vries", "Mirthe van der Laarse", "Juliette van Laarhoven", "Tessa den Teuling", "Bibi van Landen"],
      fullMale: ["Tristan Zijlemans", "Lex de Beer", "Giel Keltenie", "Xavi Becht", "Samuel Werl-Arnsberg, van", "Rafael van der Leek", "Wessel Jansdr", "Dani van Wessex"],
    },
  },
  polish: {
    names: {
      female: ["Krystyna", "Rozalia", "Sylwia", "Gaja", "Marianna", "Ewa", "Bianka", "Apolonia"],
      male: ["Sebastian", "Przemysław", "Konrad", "Gabriel", "Oskar", "Arkadiusz", "Maurycy", "Cezary"],
      fullFemale: ["Dorota Brzeźniak", "Marika Łodyga", "Dorota Wojcik", "Ida Doroszkiewicz", "Aniela Golda", "Inga Koniec", "Kamila Żakiewicz", "Malwina Stefankiewicz"],
      fullMale: ["Cezary Lalak", "Igor Grosz", "Leon Balcewicz", "Rafał Sypień", "Andrzej Szumny", "Ernest Szabla", "Leonard Lewek", "Nataniel Koperek"],
    },
  },
  portuguese: {
    names: {
      female: ["Núria", "Naiara", "Salomé", "Patrícia", "Carolina", "Alice", "Alícia", "Petra"],
      male: ["Marco", "Gonçalo", "Lisandro", "João", "Kévim", "Emanuel", "Salvador", "Tomás"],
      fullFemale: ["Maria Mendes", "Lorena Magalhães", "Benedita Mendes", "Juliana Moreira", "Juliana Faria", "Carolina Reis", "Violeta Almeida", "Yara Leite"],
      fullMale: ["Tomé Nogueira", "David Cardoso", "Martim Jesus", "Vasco Lourenço", "Paulo Moreira", "Manuel Figueiredo", "Vasco Oliveira", "Sérgio Rodrigues"],
    },
  },
  russian: {
    names: {
      female: ["Fyokla", "Viktoriya", "Akulina", "Alevtina", "Olga", "Irina", "Nina", "Marfa"],
      male: ["Ostap", "Yevstigney", "Orest", "Nikon", "Tvorimir", "Ratmir", "Rodion", "Olimpiy"],
      fullFemale: ["Anna Rybakova", "Margarita Martynova", "Margarita Zhuravleva", "Viktoriya Silina", "Yuliya Mishina", "Agafya Nosova", "Lyubov Molchanova", "Sinklitikiya Blokhina"],
      fullMale: ["Vysheslav Stepanov", "Sigizmund Mironov", "Naum Kapustin", "Seliverst Voronov", "Kallistrat Grishin", "Fadey Ignatov", "Porfiriy Dmitriyev", "Karp Belyayev"],
    },
    original: {
      female: ["Наина", "Элеонора", "Ольга", "Полина", "Антонина", "Любовь", "Анна", "Лариса"],
      male: ["Богдан", "Евграф", "Аркадий", "Серафим", "Савватий", "Давыд", "Савва", "Мирон"],
      fullFemale: ["Светлана Кириллова", "Лидия Егорова", "Людмила Мамонтова", "Акулина Орехова", "Елизавета Голубева", "Александра Князева", "Маргарита Дорофеева", "София Дьячкова"],
      fullMale: ["Савва Котов", "Добромысл Кондратьев", "Болеслав Гришин", "Антонин Дроздов", "Азарий Симонов", "Вячеслав Зыков", "Владислав Корнилов", "Юлиан Бобров"],
    },
  },
  japanese: {
    names: {
      female: ["Rika", "Yoko", "Kumiko", "Akemi", "Miki", "Naoko", "Mai", "Maaya"],
      male: ["Tsubasa", "Ryosuke", "Yoichi", "Shohei", "Takuma", "Mituru", "Yuki", "Hideki"],
      fullFemale: ["Mikako Yamada", "Maaya Suzuki", "Haruka Sasaki", "Chiyo Takahashi", "Yoko Maeda", "Akemi Fujita", "Yui Ota", "Kumiko Yamaguchi"],
      fullMale: ["Yuta Kobayashi", "Yoichi Sasaki", "Yasuhiro Watanabe", "Hideki Hashimoto", "Ryosuke Yoshida", "Jun Suzuki", "Manabu Ogawa", "Naoki Ota"],
    },
    original: {
      female: ["幹", "加奈", "春香", "香織", "花子", "知実", "あすか", "さゆり"],
      male: ["直樹", "亮介", "太郎", "直人", "学", "太一", "淳", "康弘"],
      fullFemale: ["清水 明美", "松田 香織", "遠藤 あすか", "渡辺 春香", "吉田 幹", "三浦 さゆり", "木村 あすか", "前田 明美"],
      fullMale: ["長谷川 京助", "岡田 京助", "斎藤 聡太郎", "池田 太一", "松本 和也", "斉藤 康弘", "斉藤 裕樹", "山本 淳"],
    },
  },
  korean: {
    names: {
      female: ["은정", "정순", "은주", "춘자", "경자", "현지", "수민", "수빈"],
      male: ["승민", "준호", "상철", "영진", "영길", "성호", "민재", "우진"],
      fullFemale: ["심현지", "오지영", "김현정", "이순옥", "박지원", "최수민", "이은지", "이수민"],
      fullMale: ["박주원", "주재호", "이동현", "김정수", "장성수", "배병철", "김영수", "이현우"],
    },
  },
  chinese: {
    names: {
      female: ["Yang", "Xiuying", "Yan", "Jie", "Chao", "Tao", "Lei", "Ping"],
      male: ["Lei", "Na", "Ping", "Juan", "Yang", "Yan", "Xia", "Qiang"],
      fullFemale: ["Qiang Qiu", "Gang Sun", "Ming Tian", "Ming Kang", "Jie Yi", "Chao Meng", "Xia Gao", "Jie Wan"],
      fullMale: ["Min Qian", "Xiulan Tian", "Tao Lei", "Xia Zhu", "Yang Song", "Li Li", "Gang Shao", "Xiuying Tao"],
    },
    original: {
      female: ["桂香", "丽华", "桂英", "桂珍", "玲", "春梅", "燕", "玉珍"],
      male: ["洋", "佳", "欢", "军", "刚", "楠", "健", "建华"],
      fullFemale: ["陈海燕", "冯敏", "巫霞", "洪秀英", "陈桂荣", "周桂芳", "车玉梅", "梁艳"],
      fullMale: ["廖强", "江明", "秦超", "唐斌", "蒋浩", "何杰", "樊想", "施雷"],
    },
  },
  irish: {
    names: {
      female: ["Dianne", "Alison", "Anastasia", "Treacy", "Julie", "Sara", "June", "Olivia"],
      male: ["Kilian", "Desmond", "Kiernan", "Keith", "Walter", "Philip", "Maurice", "Mel"],
      fullFemale: ["Pauline Mac Fhearadhaigh", "Sorcha Ó Fuartháin", "Ursula Ó Gabhacháin", "Ita Mac Ualtair", "Alexandra Ó Faoláin", "Debra Mac Uaid", "Yvette Ó Duibhfhinn", "Noelle Ó Maolruanaigh"],
      fullMale: ["Micheal Ó Coinnigh", "Robert Ó Héiligh", "Frank Ó Conaill", "Cathal Ó Hiarfhlatha", "Stanley Ó Maoiléide", "Niall Ó Maoiliadh", "Cillian Ó Dúnlaing", "Wesley Mac Déid"],
    },
  },
  swedish: {
    names: {
      female: ["Linnéa", "Margareta", "Liselott", "Sara", "Alice", "Vilhelmina", "Louise", "Elisabeth"],
      male: ["Felix", "Ingemar", "Rune", "David", "Ingmar", "Kim", "Johan", "Isak"],
      fullFemale: ["Ingrid Holmberg", "Gudrun Broman", "Linnéa Westman", "Svea Olsson", "Maria Söderström", "Britt Hansson", "Gunilla Persson", "Isabel Forsberg"],
      fullMale: ["Lars Lundqvist", "Joachim Fransson", "Jan Paulsson", "Julian Lundmark", "Viktor Bengtsson", "Hans Månsson", "Arthur Haglund", "Mikael Edlund"],
    },
  },
  norwegian: {
    names: {
      female: ["Sigrid", "Reidun", "Synnøve", "Silje", "Ellen", "Anita", "Anna", "Siri"],
      male: ["Odd", "Joakim", "Marius", "Kristoffer", "Leif", "Gunnar", "Stig", "Tom"],
      fullFemale: ["May Kristiansen", "Liv Johansen", "Britt Kristiansen", "Karoline Lie", "Karoline Fredriksen", "Ellen Paulsen", "Vilde Aas", "Åse Isaksen"],
      fullMale: ["Torbjørn Mikkelsen", "Erik Brekke", "Olav Henriksen", "Tor Jensen", "Sebastian Lie", "Nils Tveit", "Jan Svendsen", "Roger Solheim"],
    },
  },
  danish: {
    names: {
      female: ["Mille", "Maya", "Odette", "Sonja", "Minna", "Sine", "Tilde", "Cecilie"],
      male: ["Alexander", "Allan", "Victor", "Oscar", "Klaus", "Gunner", "Karsten", "Aage"],
      fullFemale: ["Janni Christoffersen", "Sussie Mikkelsen", "Jenny Nørgaard", "Nanna Nørgaard", "Paulina Mathiesen", "Karoline Bach", "Victoria Dahl", "Bettina Bach"],
      fullMale: ["Yan Carlsen", "Kristian Carlsen", "Freddy Mortensen", "Nils Nielsen", "Simon Østergaard", "Richard Mathiesen", "Åbjørn Johansen", "Claus Kjeldsen"],
    },
  },
  finnish: {
    names: {
      female: ["Marianne", "Marjut", "Marita", "Sisko", "Alexandra", "Tuulikki", "Marja", "Helena"],
      male: ["Jarmo", "Juhani", "Tapani", "Heikki", "Leo", "Kalevi", "Ensio", "Mikael"],
      fullFemale: ["Tuulikki Turpeinen", "Pauliina Pennanen", "Tiina Hietanen", "Irene Koskinen", "Raili Lehtinen", "Helena Mäkinen", "Marja Laine", "Helena Laaksonen"],
      fullMale: ["Sakari Leinonen", "Niklas Vesterinen", "Atte Kokkonen", "Olli Halonen", "Johannes Oksanen", "Heikki Tarvainen", "Kalevi Holmberg", "Veli Korhonen"],
    },
  },
  czech: {
    names: {
      female: ["Gabriela", "Alice", "Anastázie", "Vanda", "Leona", "Sabina", "Olga", "Petra"],
      male: ["Kamil", "Svatopluk", "Samuel", "Vojtěch", "Slavomír", "Dobroslav", "René", "Zikmund"],
      fullFemale: ["Nina Jarošová", "Hana Svobodová", "Alexandra Žáková", "Miroslava Valentová", "Zdislava Dvořáková", "Hana Pavlíková", "Milada Vávrová", "Nikola Soukupová"],
      fullMale: ["Šimon Novák", "Martin Vávra", "Vilém Konečný", "Matouš Čech", "Tadeáš Strnad", "Zdeněk Pavlík", "Zbyněk Čermák", "Přemysl Tichý"],
    },
  },
  hungarian: {
    names: {
      female: ["Tímea", "Zsófia", "Rozália", "Annamária", "Mária", "Györgyi", "Piroska", "Anna"],
      male: ["Sándor", "Attila", "Gergely", "János", "András", "Tamás", "Ferenc", "József"],
      fullFemale: ["Kerekes Tímea", "Balog Róza", "Barna Csilla", "Varga Katalin", "Antal Andrea", "Horváth Krisztina", "Fehér Gabriella", "Horváth Julianna"],
      fullMale: ["Váradi Péter", "Fehér Zsolt", "Kovács Dénes", "Kocsis Gábor", "Horváth István", "Tóth Károly", "Farkas Milán", "Kerekes József"],
    },
  },
  greek: {
    names: {
      female: ["Panoraia", "Daizi", "Rodanthi", "Chloi", "Patapia", "Frantzeska", "Venetia", "Agapi"],
      male: ["Agathonikos", "Tilemachos", "Nikos", "Zinovios", "Minoas", "Ilias", "Kyros", "Lavrentios"],
      fullFemale: ["Chrysoula Karolidou", "Kallirroi Xygkakou", "Pierrina Oikonomopoulou", "Sevastiani Taxidou", "Kydonia Porfyriadou", "Kali Goula", "Kyparissia Brouzou", "Lemonia Moraiti"],
      fullMale: ["Erotokritos Dimiskis", "Symeon Chatzivlasiou", "Ion Chouliaras", "Isaak Tsopanidis", "Paschalis Gratsias", "Veniamin Petsas", "Ierotheos Ferentinos", "Kosmas Romaiou"],
    },
    original: {
      female: ["Φιλοθέη", "Λεώνη", "Κωστούλα", "Τζένη", "Εριφύλη", "Σταυρούλα", "Μελπομένη", "Ρουμπίνη"],
      male: ["Τιμολέων", "Μαγδαληνός", "Θεμιστοκλής", "Ζαφείρης", "Αντώνιος", "Λογοθέτης", "Στέλλιος", "Νίκων"],
      fullFemale: ["Λητώ Σαλέμη", "Αριστέα Μπαλανίκα", "Φλώρα Γκιριτζιώνη", "Ζαφειρία Γιακαμόζη", "Ραλλία Καρανάνου", "Αμφιτρίτη Σιμητοπούλου", "Κόσμια Γιαννακουδάκη", "Βρυσηίς Ρόγγα"],
      fullMale: ["Κάρολος Παππάς", "Σεραφείμ Κουτσογιάννης", "Ζηνόβιος Κωστούλας", "Αγάπιος Σκορδάκης", "Επαμεινώνδας Βαλασίδης", "Αδάμ Λεμονής", "Ζαχαρίας Πετρογιάννης", "Μιχάλης Μελιτσόπουλος"],
    },
  },
  turkish: {
    names: {
      female: ["Şahdiye", "Fatigül", "Altınbike", "Arziye", "Süheyda", "Kutun", "Seblâ", "Kısmet"],
      male: ["Kocabaş", "Kılıçbay", "Ülküdeş", "Demiryürek", "Köker", "Koray", "Tulun", "Korkmazalp"],
      fullFemale: ["Zaliha Ertaş", "Sevim Çamurcuoğlu", "Rahiye Çorlu", "Sevla Akçay", "Nilcan Soylu", "Nura Yüksel", "Feden Mansız", "Algış Öcalan"],
      fullMale: ["Hidir Gül", "Sadat Akça", "Berki Manço", "Oliver Şama", "Yılma Kısakürek", "Suat Sezgin", "Okanay Güçlü", "Çıdal Eraslan"],
    },
  },
  arabic: {
    names: {
      female: ["يارا", "بنان", "أروى", "أزهار", "ليساء", "دارين", "كرمة", "شهد"],
      male: ["مؤمن", "صارم", "لمّاح", "كنان", "كنعان", "نمر", "مقداد", "مكرّم"],
      fullFemale: ["عالية الخلفاوي", "لوجين جزيني", "لينا جهينة", "جود العقيدات", "أحلام تغلب بن وائل", "نشوة الشهابي", "بنفسج غطفان", "ريف حرب"],
      fullMale: ["مُسعف عتيبة", "عبد الحفيظ ميرفاب", "مسرور بنو سعد بن ليث بن بكر", "عبد الرّؤوف الخزرج", "محجوب عسير", "مُناضل عرموني", "رباح بيروتي", "راتب بنو كنز"],
    },
  },
  indian: {
    names: {
      female: ["Falguni", "Adya", "Amara", "Wakeeta", "Mahika", "Urmi", "Manya", "Shravya"],
      male: ["Samesh", "Harish", "Samar", "Rushil", "Veer", "Victor", "Saksham", "Chakradev"],
      fullFemale: ["Veda Pillai", "Watika Prabhu", "Kavya Dube", "Advika Pall", "Ekiya Dua", "Yahvi Natarajan", "Sai Swaminathan", "Vrishti Lall"],
      fullMale: ["Theodore Mani", "Krish Chahal", "Shaurya Subramaniam", "Yatin Srinivasan", "Chandresh Pai", "Caleb Munshi", "Balveer Halder", "Azaan Talwar"],
    },
  },
  mexican: {
    names: {
      female: ["Rosario", "Perla", "Vanesa", "Salma", "Catalina", "Aida", "Aldonza", "Sara"],
      male: ["Octavio", "Hernán", "Mariano", "Julio César", "Luis", "Felipe", "Lucas", "Leonardo"],
      fullFemale: ["Silvia Otero Téllez", "María Cristina Rico Padrón", "Arcelia Rincón Nazario", "Mariana Nieto Guardado", "Cecilia Alejandro Montero", "Yuridia Tello Chávez", "Cecilia Samaniego Mercado", "Juana Villanueva Salas"],
      fullMale: ["Modesto Irizarry Uribe", "Mario Loera Jiménez", "Benjamín Perea Zúñiga", "Óliver Salcido Rosado", "Bruno Montaño Briseño", "Jacobo Berríos Espino", "Ángel Saldaña Rojo", "Aurelio de la Garza Rodríquez"],
    },
  },
  brazilian: {
    names: {
      female: ["Clarice", "Allana", "Amanda", "Pietra", "Kamilly", "Maya", "Maria Júlia", "Maria Sophia"],
      male: ["Guilherme", "Nicolas", "Miguel", "Vitor", "Raul", "Nathan", "Caleb", "Léo"],
      fullFemale: ["Raquel Freitas", "Isabella Cassiano", "Alice Vasconcelos", "Marcela Silveira", "Zoe Carvalho", "Daniela Monteiro", "Lívia Sousa", "Maria Helena Pastor"],
      fullMale: ["Samuel Melo", "João Sousa", "Yuri Sampaio", "Pedro Lucas da Paz", "João Felipe Borges", "Otto Pereira", "Rodrigo Monteiro", "Rhavi Brito"],
    },
  },
};
