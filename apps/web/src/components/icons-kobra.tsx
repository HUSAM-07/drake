// The icon registry for components/kobra/ (the Kobra set on /brand): everything in icons.tsx plus
// the extra Phosphor glyphs only those components use. It lives apart so the app's own icon chunk
// doesn't carry them; scripts/check-design.mjs allows Phosphor imports only here and in icons.tsx.
import {
  AirplaneTilt as PAirplaneTilt,
  Anchor as PAnchor,
  AppWindow as PAppWindow,
  ArrowCircleRight as PArrowCircleRight,
  ArrowClockwise as PArrowClockwise,
  ArrowDown as PArrowDown,
  ArrowElbowDownLeft as PArrowElbowDownLeft,
  ArrowFatUp as PArrowFatUp,
  ArrowUUpLeft as PArrowUUpLeft,
  ArrowUUpRight as PArrowUUpRight,
  ArrowsDownUp as PArrowsDownUp,
  ArrowsLeftRight as PArrowsLeftRight,
  Article as PArticle,
  Asterisk as PAsterisk,
  At as PAt,
  Atom as PAtom,
  Backspace as PBackspace,
  BookmarkSimple as PBookmarkSimple,
  Bridge as PBridge,
  Briefcase as PBriefcase,
  Browser as PBrowser,
  Bug as PBug,
  Buildings as PBuildings,
  CalendarDots as PCalendarDots,
  Camera as PCamera,
  CaretDoubleLeft as PCaretDoubleLeft,
  CaretDoubleRight as PCaretDoubleRight,
  CaretLeft as PCaretLeft,
  CaretUp as PCaretUp,
  Cat as PCat,
  ChartBar as PChartBar,
  ChartLine as PChartLine,
  ChartPie as PChartPie,
  ChatText as PChatText,
  CheckSquare as PCheckSquare,
  CircleDashed as PCircleDashed,
  CircleHalf as PCircleHalf,
  ClipboardText as PClipboardText,
  ClockClockwise as PClockClockwise,
  ClockCounterClockwise as PClockCounterClockwise,
  ClosedCaptioning as PClosedCaptioning,
  CloudArrowUp as PCloudArrowUp,
  CodeSimple as PCodeSimple,
  Coffee as PCoffee,
  Columns as PColumns,
  Command as PCommand,
  CornersIn as PCornersIn,
  CornersOut as PCornersOut,
  Crown as PCrown,
  Cube as PCube,
  CurrencyDollar as PCurrencyDollar,
  CursorText as PCursorText,
  DeviceMobile as PDeviceMobile,
  Diamond as PDiamond,
  DotsThreeVertical as PDotsThreeVertical,
  DownloadSimple as PDownloadSimple,
  Drop as PDrop,
  Envelope as PEnvelope,
  Eye as PEye,
  Eyedropper as PEyedropper,
  Feather as PFeather,
  FileArrowUp as PFileArrowUp,
  FileCode as PFileCode,
  FileCsv as PFileCsv,
  FileDoc as PFileDoc,
  FileImage as PFileImage,
  FilePdf as PFilePdf,
  FilePpt as PFilePpt,
  FileTxt as PFileTxt,
  FileXls as PFileXls,
  FileZip as PFileZip,
  Files as PFiles,
  FilmStrip as PFilmStrip,
  Fire as PFire,
  Flag as PFlag,
  FunnelSimple as PFunnelSimple,
  GameController as PGameController,
  Gift as PGift,
  GitCommit as PGitCommit,
  GitDiff as PGitDiff,
  GitMerge as PGitMerge,
  Graph as PGraph,
  GridFour as PGridFour,
  HandGrabbing as PHandGrabbing,
  HardDrives as PHardDrives,
  Heart as PHeart,
  Hourglass as PHourglass,
  House as PHouse,
  Image as PImage,
  Images as PImages,
  KeyReturn as PKeyReturn,
  Leaf as PLeaf,
  Lightbulb as PLightbulb,
  Lightning as PLightning,
  LinkBreak as PLinkBreak,
  ListBullets as PListBullets,
  ListNumbers as PListNumbers,
  Lock as PLock,
  MagicWand as PMagicWand,
  MagnifyingGlassPlus as PMagnifyingGlassPlus,
  MapPin as PMapPin,
  Megaphone as PMegaphone,
  MicrophoneSlash as PMicrophoneSlash,
  Minus as PMinus,
  Mountains as PMountains,
  MusicNote as PMusicNote,
  NotePencil as PNotePencil,
  Notebook as PNotebook,
  Package as PPackage,
  PaperPlaneRight as PPaperPlaneRight,
  PictureInPicture as PPictureInPicture,
  Planet as PPlanet,
  Plant as PPlant,
  PlayCircle as PPlayCircle,
  Plugs as PPlugs,
  Printer as PPrinter,
  Question as PQuestion,
  Quotes as PQuotes,
  Rows as PRows,
  SealCheck as PSealCheck,
  ShareNetwork as PShareNetwork,
  Shuffle as PShuffle,
  SignIn as PSignIn,
  Snowflake as PSnowflake,
  SortAscending as PSortAscending,
  SpeakerHigh as PSpeakerHigh,
  SpeakerLow as PSpeakerLow,
  SpeakerX as PSpeakerX,
  SquareHalf as PSquareHalf,
  Star as PStar,
  StopCircle as PStopCircle,
  Tag as PTag,
  TextAlignCenter as PTextAlignCenter,
  TextAlignJustify as PTextAlignJustify,
  TextAlignLeft as PTextAlignLeft,
  TextAlignRight as PTextAlignRight,
  TextB as PTextB,
  TextItalic as PTextItalic,
  TextStrikethrough as PTextStrikethrough,
  TextUnderline as PTextUnderline,
  Timer as PTimer,
  TreeStructure as PTreeStructure,
  TrendDown as PTrendDown,
  TrendUp as PTrendUp,
  Trophy as PTrophy,
  UploadSimple as PUploadSimple,
  UserCircle as PUserCircle,
  Wallet as PWallet,
  WarningCircle as PWarningCircle,
  Waves as PWaves,
} from "@phosphor-icons/react";
import { icon } from "./icons";

export * from "./icons";

export const Minus = icon(PMinus, "Minus");
export const CaretLeft = icon(PCaretLeft, "CaretLeft");
export const CaretUp = icon(PCaretUp, "CaretUp");
export const CaretDoubleLeft = icon(PCaretDoubleLeft, "CaretDoubleLeft");
export const CaretDoubleRight = icon(PCaretDoubleRight, "CaretDoubleRight");
export const RotateCw = icon(PArrowClockwise, "RotateCw");
export const SkipForward10 = icon(PClockClockwise, "SkipForward10");
export const SkipBack10 = icon(PClockCounterClockwise, "SkipBack10");
export const SpeakerHigh = icon(PSpeakerHigh, "SpeakerHigh");
export const SpeakerLow = icon(PSpeakerLow, "SpeakerLow");
export const SpeakerX = icon(PSpeakerX, "SpeakerX");
export const CornersOut = icon(PCornersOut, "CornersOut");
export const CornersIn = icon(PCornersIn, "CornersIn");
export const PictureInPicture = icon(PPictureInPicture, "PictureInPicture");
export const ClosedCaptioning = icon(PClosedCaptioning, "ClosedCaptioning");
export const Download = icon(PDownloadSimple, "Download");
export const Upload = icon(PUploadSimple, "Upload");
export const Eye = icon(PEye, "Eye");
export const Heart = icon(PHeart, "Heart");
export const Star = icon(PStar, "Star");
export const Bookmark = icon(PBookmarkSimple, "Bookmark");
export const MapPin = icon(PMapPin, "MapPin");
export const Command = icon(PCommand, "Command");
export const CornerDownLeft = icon(PArrowElbowDownLeft, "CornerDownLeft");
export const AlignLeft = icon(PTextAlignLeft, "AlignLeft");
export const AlignCenter = icon(PTextAlignCenter, "AlignCenter");
export const AlignRight = icon(PTextAlignRight, "AlignRight");
export const AlignJustify = icon(PTextAlignJustify, "AlignJustify");
export const Bold = icon(PTextB, "Bold");
export const Italic = icon(PTextItalic, "Italic");
export const Underline = icon(PTextUnderline, "Underline");
export const Strikethrough = icon(PTextStrikethrough, "Strikethrough");
export const CodeSimple = icon(PCodeSimple, "CodeSimple");
export const FilePdf = icon(PFilePdf, "FilePdf");
export const FileDoc = icon(PFileDoc, "FileDoc");
export const FileXls = icon(PFileXls, "FileXls");
export const FilePpt = icon(PFilePpt, "FilePpt");
export const FileZip = icon(PFileZip, "FileZip");
export const FileImage = icon(PFileImage, "FileImage");
export const FileCsv = icon(PFileCsv, "FileCsv");
export const FileTxt = icon(PFileTxt, "FileTxt");
export const FileUp = icon(PFileArrowUp, "FileUp");
export const FileCode = icon(PFileCode, "FileCode");
export const Files = icon(PFiles, "Files");
export const ImageIcon = icon(PImage, "ImageIcon");
export const Images = icon(PImages, "Images");
export const FilmStrip = icon(PFilmStrip, "FilmStrip");
export const MoreVertical = icon(PDotsThreeVertical, "MoreVertical");
export const Funnel = icon(PFunnelSimple, "Funnel");
export const SortAscending = icon(PSortAscending, "SortAscending");
export const ArrowDown = icon(PArrowDown, "ArrowDown");
export const ArrowsDownUp = icon(PArrowsDownUp, "ArrowsDownUp");
export const Tag = icon(PTag, "Tag");
export const Briefcase = icon(PBriefcase, "Briefcase");
export const UserCircle = icon(PUserCircle, "UserCircle");
export const Buildings = icon(PBuildings, "Buildings");
export const ChartLine = icon(PChartLine, "ChartLine");
export const ChartBar = icon(PChartBar, "ChartBar");
export const ChartPie = icon(PChartPie, "ChartPie");
export const TrendUp = icon(PTrendUp, "TrendUp");
export const TrendDown = icon(PTrendDown, "TrendDown");
export const Lightbulb = icon(PLightbulb, "Lightbulb");
export const MagicWand = icon(PMagicWand, "MagicWand");
export const MicOff = icon(PMicrophoneSlash, "MicOff");
export const StopCircle = icon(PStopCircle, "StopCircle");
export const SendRight = icon(PPaperPlaneRight, "SendRight");
export const At = icon(PAt, "At");
export const ShareNetwork = icon(PShareNetwork, "ShareNetwork");
export const CircleDashed = icon(PCircleDashed, "CircleDashed");
export const CircleHalf = icon(PCircleHalf, "CircleHalf");
export const ArrowCircleRight = icon(PArrowCircleRight, "ArrowCircleRight");
export const WarningCircle = icon(PWarningCircle, "WarningCircle");
export const Question = icon(PQuestion, "Question");
export const ListBullets = icon(PListBullets, "ListBullets");
export const ListNumbers = icon(PListNumbers, "ListNumbers");
export const Rows = icon(PRows, "Rows");
export const Columns = icon(PColumns, "Columns");
export const House = icon(PHouse, "House");
export const Lock = icon(PLock, "Lock");
export const LinkBreak = icon(PLinkBreak, "LinkBreak");
export const NotePencil = icon(PNotePencil, "NotePencil");
export const ClipboardText = icon(PClipboardText, "ClipboardText");
export const Undo = icon(PArrowUUpLeft, "Undo");
export const Redo = icon(PArrowUUpRight, "Redo");
export const Printer = icon(PPrinter, "Printer");
export const GridFour = icon(PGridFour, "GridFour");
export const Atom = icon(PAtom, "Atom");
export const Package = icon(PPackage, "Package");
export const SealCheck = icon(PSealCheck, "SealCheck");
export const Timer = icon(PTimer, "Timer");
export const Hourglass = icon(PHourglass, "Hourglass");
export const ZoomIn = icon(PMagnifyingGlassPlus, "ZoomIn");
export const Envelope = icon(PEnvelope, "Envelope");
export const ChatText = icon(PChatText, "ChatText");
export const Quotes = icon(PQuotes, "Quotes");
export const Notebook = icon(PNotebook, "Notebook");
export const Article = icon(PArticle, "Article");
export const Megaphone = icon(PMegaphone, "Megaphone");
export const Flag = icon(PFlag, "Flag");
export const Airplane = icon(PAirplaneTilt, "Airplane");
export const Bug = icon(PBug, "Bug");
export const GitMerge = icon(PGitMerge, "GitMerge");
export const GitCommit = icon(PGitCommit, "GitCommit");
export const GitDiff = icon(PGitDiff, "GitDiff");
export const Browser = icon(PBrowser, "Browser");
export const AppWindow = icon(PAppWindow, "AppWindow");
export const Cube = icon(PCube, "Cube");
export const Eyedropper = icon(PEyedropper, "Eyedropper");
export const Drop = icon(PDrop, "Drop");
export const Shuffle = icon(PShuffle, "Shuffle");
export const ArrowsLeftRight = icon(PArrowsLeftRight, "ArrowsLeftRight");
export const SquareHalf = icon(PSquareHalf, "SquareHalf");
export const Feather = icon(PFeather, "Feather");
export const Fire = icon(PFire, "Fire");
export const Leaf = icon(PLeaf, "Leaf");
export const Mountains = icon(PMountains, "Mountains");
export const Waves = icon(PWaves, "Waves");
export const CloudUpload = icon(PCloudArrowUp, "CloudUpload");
export const HardDrives = icon(PHardDrives, "HardDrives");
export const Wallet = icon(PWallet, "Wallet");
export const CursorText = icon(PCursorText, "CursorText");
export const HandGrabbing = icon(PHandGrabbing, "HandGrabbing");
export const PlayCircle = icon(PPlayCircle, "PlayCircle");
export const Shift = icon(PArrowFatUp, "Shift");
export const KeyReturn = icon(PKeyReturn, "KeyReturn");
export const Backspace = icon(PBackspace, "Backspace");
export const CheckSquare = icon(PCheckSquare, "CheckSquare");
export const Diamond = icon(PDiamond, "Diamond");
export const Asterisk = icon(PAsterisk, "Asterisk");
export const TreeStructure = icon(PTreeStructure, "TreeStructure");
export const CalendarDots = icon(PCalendarDots, "CalendarDots");
export const DeviceMobile = icon(PDeviceMobile, "DeviceMobile");
export const SignIn = icon(PSignIn, "SignIn");
export const Graph = icon(PGraph, "Graph");
export const Bridge = icon(PBridge, "Bridge");
export const Gift = icon(PGift, "Gift");
export const Coffee = icon(PCoffee, "Coffee");
export const Lightning = icon(PLightning, "Lightning");
export const CurrencyDollar = icon(PCurrencyDollar, "CurrencyDollar");
export const Trophy = icon(PTrophy, "Trophy");
export const History = icon(PClockCounterClockwise, "History");
export const Plugs = icon(PPlugs, "Plugs");
export const Camera = icon(PCamera, "Camera");
export const Crown = icon(PCrown, "Crown");
export const Planet = icon(PPlanet, "Planet");
export const Cat = icon(PCat, "Cat");
export const MusicNote = icon(PMusicNote, "MusicNote");
export const Anchor = icon(PAnchor, "Anchor");
export const Snowflake = icon(PSnowflake, "Snowflake");
export const GameController = icon(PGameController, "GameController");
export const Plant = icon(PPlant, "Plant");
