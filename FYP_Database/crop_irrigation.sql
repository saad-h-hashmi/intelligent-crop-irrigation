-- =====================================================================
--  crop_irrigation  -  database for the FYP
--  "Intelligent Crop Irrigation and Fertilizer Management System"
--  MySQL 8.0 or newer.  Created and tested on MySQL 8.0.46 with Django 5.2 + DRF.
--
--  HOW TO RUN (MySQL Workbench):
--    1. Connect to your local server as root.
--    2. File > Open SQL Script... > choose this file.
--    3. Press the lightning-bolt button (Execute all).
--    4. Click the refresh icon in the SCHEMAS panel: "crop_irrigation" appears.
--
--  WHAT IT CREATES:
--    * database crop_irrigation (utf8mb4)
--    * 17 project tables + Django's own tables (auth_user, django_migrations ...)
--    * reference data, Pakistan first: 4 crops (Wheat, Rice (Basmati),
--      Maize (Spring), Sugarcane), 21 growth stages, 21 irrigation rules,
--      44 fertilizer rules, 16 system settings.  Every row has a "source" column.
--    * 2 helper views: v_field_current_stage, v_fertilizer_plan
--    * MySQL user fyp_user (password FypIrrigation#2026) used by Django.
--
--  WARNING: running this file again DELETES the tables and everything in them
--  and puts back the original data.
-- =====================================================================

-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
--
-- Host: localhost    Database: crop_irrigation
-- ------------------------------------------------------
-- Server version	8.0.46-0ubuntu0.24.04.5

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `crop_irrigation`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `crop_irrigation` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;

USE `crop_irrigation`;

--
-- Table structure for table `auth_group`
--

DROP TABLE IF EXISTS `auth_group`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_group` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_group`
--

LOCK TABLES `auth_group` WRITE;
/*!40000 ALTER TABLE `auth_group` DISABLE KEYS */;
/*!40000 ALTER TABLE `auth_group` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `auth_group_permissions`
--

DROP TABLE IF EXISTS `auth_group_permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_group_permissions` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `group_id` int NOT NULL,
  `permission_id` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_group_permissions_group_id_permission_id_0cd325b0_uniq` (`group_id`,`permission_id`),
  KEY `auth_group_permissio_permission_id_84c5c92e_fk_auth_perm` (`permission_id`),
  CONSTRAINT `auth_group_permissio_permission_id_84c5c92e_fk_auth_perm` FOREIGN KEY (`permission_id`) REFERENCES `auth_permission` (`id`),
  CONSTRAINT `auth_group_permissions_group_id_b120cbf9_fk_auth_group_id` FOREIGN KEY (`group_id`) REFERENCES `auth_group` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_group_permissions`
--

LOCK TABLES `auth_group_permissions` WRITE;
/*!40000 ALTER TABLE `auth_group_permissions` DISABLE KEYS */;
/*!40000 ALTER TABLE `auth_group_permissions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `auth_permission`
--

DROP TABLE IF EXISTS `auth_permission`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_permission` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content_type_id` int NOT NULL,
  `codename` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_permission_content_type_id_codename_01ab375a_uniq` (`content_type_id`,`codename`),
  CONSTRAINT `auth_permission_content_type_id_2f476e4b_fk_django_co` FOREIGN KEY (`content_type_id`) REFERENCES `django_content_type` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=101 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_permission`
--

LOCK TABLES `auth_permission` WRITE;
/*!40000 ALTER TABLE `auth_permission` DISABLE KEYS */;
INSERT INTO `auth_permission` VALUES (1,'Can add log entry',1,'add_logentry'),(2,'Can change log entry',1,'change_logentry'),(3,'Can delete log entry',1,'delete_logentry'),(4,'Can view log entry',1,'view_logentry'),(5,'Can add permission',2,'add_permission'),(6,'Can change permission',2,'change_permission'),(7,'Can delete permission',2,'delete_permission'),(8,'Can view permission',2,'view_permission'),(9,'Can add group',3,'add_group'),(10,'Can change group',3,'change_group'),(11,'Can delete group',3,'delete_group'),(12,'Can view group',3,'view_group'),(13,'Can add user',4,'add_user'),(14,'Can change user',4,'change_user'),(15,'Can delete user',4,'delete_user'),(16,'Can view user',4,'view_user'),(17,'Can add content type',5,'add_contenttype'),(18,'Can change content type',5,'change_contenttype'),(19,'Can delete content type',5,'delete_contenttype'),(20,'Can view content type',5,'view_contenttype'),(21,'Can add session',6,'add_session'),(22,'Can change session',6,'change_session'),(23,'Can delete session',6,'delete_session'),(24,'Can view session',6,'view_session'),(25,'Can add Token',7,'add_token'),(26,'Can change Token',7,'change_token'),(27,'Can delete Token',7,'delete_token'),(28,'Can view Token',7,'view_token'),(29,'Can add Token',8,'add_tokenproxy'),(30,'Can change Token',8,'change_tokenproxy'),(31,'Can delete Token',8,'delete_tokenproxy'),(32,'Can view Token',8,'view_tokenproxy'),(33,'Can add crop',9,'add_crop'),(34,'Can change crop',9,'change_crop'),(35,'Can delete crop',9,'delete_crop'),(36,'Can view crop',9,'view_crop'),(37,'Can add fertilizer rule',10,'add_fertilizerrule'),(38,'Can change fertilizer rule',10,'change_fertilizerrule'),(39,'Can delete fertilizer rule',10,'delete_fertilizerrule'),(40,'Can view fertilizer rule',10,'view_fertilizerrule'),(41,'Can add system setting',11,'add_systemsetting'),(42,'Can change system setting',11,'change_systemsetting'),(43,'Can delete system setting',11,'delete_systemsetting'),(44,'Can view system setting',11,'view_systemsetting'),(45,'Can add device',12,'add_device'),(46,'Can change device',12,'change_device'),(47,'Can delete device',12,'delete_device'),(48,'Can view device',12,'view_device'),(49,'Can add farmer profile',13,'add_farmerprofile'),(50,'Can change farmer profile',13,'change_farmerprofile'),(51,'Can delete farmer profile',13,'delete_farmerprofile'),(52,'Can view farmer profile',13,'view_farmerprofile'),(53,'Can add field',14,'add_field'),(54,'Can change field',14,'change_field'),(55,'Can delete field',14,'delete_field'),(56,'Can view field',14,'view_field'),(57,'Can add fertilizer application',15,'add_fertilizerapplication'),(58,'Can change fertilizer application',15,'change_fertilizerapplication'),(59,'Can delete fertilizer application',15,'delete_fertilizerapplication'),(60,'Can view fertilizer application',15,'view_fertilizerapplication'),(61,'Can add growth stage',16,'add_growthstage'),(62,'Can change growth stage',16,'change_growthstage'),(63,'Can delete growth stage',16,'delete_growthstage'),(64,'Can view growth stage',16,'view_growthstage'),(65,'Can add irrigation decision',17,'add_irrigationdecision'),(66,'Can change irrigation decision',17,'change_irrigationdecision'),(67,'Can delete irrigation decision',17,'delete_irrigationdecision'),(68,'Can view irrigation decision',17,'view_irrigationdecision'),(69,'Can add irrigation command',18,'add_irrigationcommand'),(70,'Can change irrigation command',18,'change_irrigationcommand'),(71,'Can delete irrigation command',18,'delete_irrigationcommand'),(72,'Can view irrigation command',18,'view_irrigationcommand'),(73,'Can add irrigation event',19,'add_irrigationevent'),(74,'Can change irrigation event',19,'change_irrigationevent'),(75,'Can delete irrigation event',19,'delete_irrigationevent'),(76,'Can view irrigation event',19,'view_irrigationevent'),(77,'Can add irrigation rule',20,'add_irrigationrule'),(78,'Can change irrigation rule',20,'change_irrigationrule'),(79,'Can delete irrigation rule',20,'delete_irrigationrule'),(80,'Can view irrigation rule',20,'view_irrigationrule'),(81,'Can add irrigation schedule',21,'add_irrigationschedule'),(82,'Can change irrigation schedule',21,'change_irrigationschedule'),(83,'Can delete irrigation schedule',21,'delete_irrigationschedule'),(84,'Can view irrigation schedule',21,'view_irrigationschedule'),(85,'Can add notification',22,'add_notification'),(86,'Can change notification',22,'change_notification'),(87,'Can delete notification',22,'delete_notification'),(88,'Can view notification',22,'view_notification'),(89,'Can add sensor reading',23,'add_sensorreading'),(90,'Can change sensor reading',23,'change_sensorreading'),(91,'Can delete sensor reading',23,'delete_sensorreading'),(92,'Can view sensor reading',23,'view_sensorreading'),(93,'Can add soil reading',24,'add_soilreading'),(94,'Can change soil reading',24,'change_soilreading'),(95,'Can delete soil reading',24,'delete_soilreading'),(96,'Can view soil reading',24,'view_soilreading'),(97,'Can add weather data',25,'add_weatherdata'),(98,'Can change weather data',25,'change_weatherdata'),(99,'Can delete weather data',25,'delete_weatherdata'),(100,'Can view weather data',25,'view_weatherdata');
/*!40000 ALTER TABLE `auth_permission` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `auth_user`
--

DROP TABLE IF EXISTS `auth_user`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_user` (
  `id` int NOT NULL AUTO_INCREMENT,
  `password` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_login` datetime(6) DEFAULT NULL,
  `is_superuser` tinyint(1) NOT NULL,
  `username` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `first_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(254) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_staff` tinyint(1) NOT NULL,
  `is_active` tinyint(1) NOT NULL,
  `date_joined` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_user`
--

LOCK TABLES `auth_user` WRITE;
/*!40000 ALTER TABLE `auth_user` DISABLE KEYS */;
/*!40000 ALTER TABLE `auth_user` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `auth_user_groups`
--

DROP TABLE IF EXISTS `auth_user_groups`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_user_groups` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `group_id` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_user_groups_user_id_group_id_94350c0c_uniq` (`user_id`,`group_id`),
  KEY `auth_user_groups_group_id_97559544_fk_auth_group_id` (`group_id`),
  CONSTRAINT `auth_user_groups_group_id_97559544_fk_auth_group_id` FOREIGN KEY (`group_id`) REFERENCES `auth_group` (`id`),
  CONSTRAINT `auth_user_groups_user_id_6a12ed8b_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_user_groups`
--

LOCK TABLES `auth_user_groups` WRITE;
/*!40000 ALTER TABLE `auth_user_groups` DISABLE KEYS */;
/*!40000 ALTER TABLE `auth_user_groups` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `auth_user_user_permissions`
--

DROP TABLE IF EXISTS `auth_user_user_permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_user_user_permissions` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `permission_id` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_user_user_permissions_user_id_permission_id_14a6b632_uniq` (`user_id`,`permission_id`),
  KEY `auth_user_user_permi_permission_id_1fbb5f2c_fk_auth_perm` (`permission_id`),
  CONSTRAINT `auth_user_user_permi_permission_id_1fbb5f2c_fk_auth_perm` FOREIGN KEY (`permission_id`) REFERENCES `auth_permission` (`id`),
  CONSTRAINT `auth_user_user_permissions_user_id_a95ead1b_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `auth_user_user_permissions`
--

LOCK TABLES `auth_user_user_permissions` WRITE;
/*!40000 ALTER TABLE `auth_user_user_permissions` DISABLE KEYS */;
/*!40000 ALTER TABLE `auth_user_user_permissions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `authtoken_token`
--

DROP TABLE IF EXISTS `authtoken_token`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `authtoken_token` (
  `key` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created` datetime(6) NOT NULL,
  `user_id` int NOT NULL,
  PRIMARY KEY (`key`),
  UNIQUE KEY `user_id` (`user_id`),
  CONSTRAINT `authtoken_token_user_id_35299eff_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `authtoken_token`
--

LOCK TABLES `authtoken_token` WRITE;
/*!40000 ALTER TABLE `authtoken_token` DISABLE KEYS */;
/*!40000 ALTER TABLE `authtoken_token` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `crop`
--

DROP TABLE IF EXISTS `crop`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `crop` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `total_days` smallint unsigned NOT NULL,
  `notes` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  CONSTRAINT `crop_chk_1` CHECK ((`total_days` >= 0))
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `crop`
--

LOCK TABLES `crop` WRITE;
/*!40000 ALTER TABLE `crop` DISABLE KEYS */;
INSERT INTO `crop` VALUES (1,'Wheat',150,'Irrigated wheat, central Punjab. Day 0 = sowing date. Stage days follow the PMD Faisalabad 2022-23 observations (sown 10 Nov, full maturity by day 149). Punjab Agriculture Department advises finishing sowing in irrigated areas by 20 November.'),(2,'Rice (Basmati)',115,'Transplanted basmati rice, Punjab. Day 0 = TRANSPLANTING date (enter the transplanting date as the field\'s planting date). Nursery is sown 1-25 June; Super Basmati is listed at 115 days to maturity (RRI Kala Shah Kaku), taken here as counted from transplanting. The 115 days are split into the four FAO-56 stages in FAO\'s rice proportions (30:30:60:30) because no Pakistani stage-length table was found.'),(3,'Maize (Spring)',140,'Spring maize, Punjab: sown mid-January to end of February (Punjab Agriculture Department) or first week of February to first week of March (Dawn). Day 0 = sowing date. Stage lengths from FAO-56 Table 11, maize (grain) planted Dec/Jan in an arid climate (25/40/45/30 days). Autumn maize (sown late July to mid-August) is not modelled separately.'),(4,'Sugarcane',360,'Sugarcane plant crop. Day 0 = planting date. Spring planting mid-February to end of March, autumn planting early September to mid-October (Agriculture Department Sindh). Growth phases from Technology Times (Pakistan). Fertilizer split days assume spring planting around early March.');
/*!40000 ALTER TABLE `crop` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `device`
--

DROP TABLE IF EXISTS `device`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `device` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `api_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_seen_at` datetime(6) DEFAULT NULL,
  `reservoir_empty_cm` decimal(5,1) DEFAULT NULL,
  `reservoir_full_cm` decimal(5,1) DEFAULT NULL,
  `reservoir_capacity_l` decimal(7,2) DEFAULT NULL,
  `low_level_pct` smallint unsigned NOT NULL,
  `critical_level_pct` smallint unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `owner_id` int NOT NULL,
  `sync_counted_since` datetime(6) DEFAULT NULL,
  `sync_missed` int unsigned NOT NULL DEFAULT '0',
  `sync_received` int unsigned NOT NULL DEFAULT '0',
  `sync_repeats` int unsigned NOT NULL DEFAULT '0',
  `sync_restarts` int unsigned NOT NULL DEFAULT '0',
  `sync_seq` int unsigned DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `api_key` (`api_key`),
  KEY `device_owner_id_92401172_fk_auth_user_id` (`owner_id`),
  CONSTRAINT `device_owner_id_92401172_fk_auth_user_id` FOREIGN KEY (`owner_id`) REFERENCES `auth_user` (`id`),
  CONSTRAINT `device_chk_1` CHECK ((`low_level_pct` >= 0)),
  CONSTRAINT `device_chk_2` CHECK ((`critical_level_pct` >= 0)),
  CONSTRAINT `device_chk_3` CHECK ((`sync_missed` >= 0)),
  CONSTRAINT `device_chk_4` CHECK ((`sync_received` >= 0)),
  CONSTRAINT `device_chk_5` CHECK ((`sync_repeats` >= 0)),
  CONSTRAINT `device_chk_6` CHECK ((`sync_restarts` >= 0)),
  CONSTRAINT `device_chk_7` CHECK ((`sync_seq` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `device`
--

LOCK TABLES `device` WRITE;
/*!40000 ALTER TABLE `device` DISABLE KEYS */;
/*!40000 ALTER TABLE `device` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `django_admin_log`
--

DROP TABLE IF EXISTS `django_admin_log`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `django_admin_log` (
  `id` int NOT NULL AUTO_INCREMENT,
  `action_time` datetime(6) NOT NULL,
  `object_id` longtext COLLATE utf8mb4_unicode_ci,
  `object_repr` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action_flag` smallint unsigned NOT NULL,
  `change_message` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `content_type_id` int DEFAULT NULL,
  `user_id` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `django_admin_log_content_type_id_c4bce8eb_fk_django_co` (`content_type_id`),
  KEY `django_admin_log_user_id_c564eba6_fk_auth_user_id` (`user_id`),
  CONSTRAINT `django_admin_log_content_type_id_c4bce8eb_fk_django_co` FOREIGN KEY (`content_type_id`) REFERENCES `django_content_type` (`id`),
  CONSTRAINT `django_admin_log_user_id_c564eba6_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`),
  CONSTRAINT `django_admin_log_chk_1` CHECK ((`action_flag` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `django_admin_log`
--

LOCK TABLES `django_admin_log` WRITE;
/*!40000 ALTER TABLE `django_admin_log` DISABLE KEYS */;
/*!40000 ALTER TABLE `django_admin_log` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `django_content_type`
--

DROP TABLE IF EXISTS `django_content_type`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `django_content_type` (
  `id` int NOT NULL AUTO_INCREMENT,
  `app_label` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `model` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `django_content_type_app_label_model_76bd3d3b_uniq` (`app_label`,`model`)
) ENGINE=InnoDB AUTO_INCREMENT=26 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `django_content_type`
--

LOCK TABLES `django_content_type` WRITE;
/*!40000 ALTER TABLE `django_content_type` DISABLE KEYS */;
INSERT INTO `django_content_type` VALUES (1,'admin','logentry'),(3,'auth','group'),(2,'auth','permission'),(4,'auth','user'),(7,'authtoken','token'),(8,'authtoken','tokenproxy'),(5,'contenttypes','contenttype'),(9,'irrigation','crop'),(12,'irrigation','device'),(13,'irrigation','farmerprofile'),(15,'irrigation','fertilizerapplication'),(10,'irrigation','fertilizerrule'),(14,'irrigation','field'),(16,'irrigation','growthstage'),(18,'irrigation','irrigationcommand'),(17,'irrigation','irrigationdecision'),(19,'irrigation','irrigationevent'),(20,'irrigation','irrigationrule'),(21,'irrigation','irrigationschedule'),(22,'irrigation','notification'),(23,'irrigation','sensorreading'),(24,'irrigation','soilreading'),(11,'irrigation','systemsetting'),(25,'irrigation','weatherdata'),(6,'sessions','session');
/*!40000 ALTER TABLE `django_content_type` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `django_migrations`
--

DROP TABLE IF EXISTS `django_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `django_migrations` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `app` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `applied` datetime(6) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=30 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `django_migrations`
--

LOCK TABLES `django_migrations` WRITE;
/*!40000 ALTER TABLE `django_migrations` DISABLE KEYS */;
INSERT INTO `django_migrations` VALUES (1,'contenttypes','0001_initial','2026-12-08 09:15:25.816824'),(2,'auth','0001_initial','2026-12-08 09:15:25.937476'),(3,'admin','0001_initial','2026-12-08 09:15:25.969741'),(4,'admin','0002_logentry_remove_auto_add','2026-12-08 09:15:25.978767'),(5,'admin','0003_logentry_add_action_flag_choices','2026-12-08 09:15:25.983490'),(6,'contenttypes','0002_remove_content_type_name','2026-12-08 09:15:26.019615'),(7,'auth','0002_alter_permission_name_max_length','2026-12-08 09:15:26.039145'),(8,'auth','0003_alter_user_email_max_length','2026-12-08 09:15:26.053173'),(9,'auth','0004_alter_user_username_opts','2026-12-08 09:15:26.061624'),(10,'auth','0005_alter_user_last_login_null','2026-12-08 09:15:26.080517'),(11,'auth','0006_require_contenttypes_0002','2026-12-08 09:15:26.082065'),(12,'auth','0007_alter_validators_add_error_messages','2026-12-08 09:15:26.085643'),(13,'auth','0008_alter_user_username_max_length','2026-12-08 09:15:26.103591'),(14,'auth','0009_alter_user_last_name_max_length','2026-12-08 09:15:26.119519'),(15,'auth','0010_alter_group_name_max_length','2026-12-08 09:15:26.127859'),(16,'auth','0011_update_proxy_permissions','2026-12-08 09:15:26.131440'),(17,'auth','0012_alter_user_first_name_max_length','2026-12-08 09:15:26.147580'),(18,'authtoken','0001_initial','2026-12-08 09:15:26.164763'),(19,'authtoken','0002_auto_20160226_1747','2026-12-08 09:15:26.177141'),(20,'authtoken','0003_tokenproxy','2026-12-08 09:15:26.178400'),(21,'authtoken','0004_alter_tokenproxy_options','2026-12-08 09:15:26.181057'),(22,'irrigation','0001_initial','2026-12-08 09:15:26.835524'),(23,'irrigation','0002_reference_data','2026-12-08 09:15:26.874197'),(24,'irrigation','0003_helper_views','2026-12-08 09:15:26.891039'),(25,'irrigation','0004_backend_settings','2026-12-08 09:15:26.911602'),(26,'irrigation','0005_sensorreading_light_lux','2026-12-08 09:15:26.924814'),(27,'irrigation','0006_decision_and_notification_params','2026-12-08 09:15:26.965121'),(28,'irrigation','0007_settle_stop_reason_extra_fertilizer_sync_numbers','2026-12-08 09:15:27.260425'),(29,'sessions','0001_initial','2026-12-08 09:15:27.269090');
/*!40000 ALTER TABLE `django_migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `django_session`
--

DROP TABLE IF EXISTS `django_session`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `django_session` (
  `session_key` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_data` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `expire_date` datetime(6) NOT NULL,
  PRIMARY KEY (`session_key`),
  KEY `django_session_expire_date_a5c62663` (`expire_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `django_session`
--

LOCK TABLES `django_session` WRITE;
/*!40000 ALTER TABLE `django_session` DISABLE KEYS */;
/*!40000 ALTER TABLE `django_session` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `farmer_profile`
--

DROP TABLE IF EXISTS `farmer_profile`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `farmer_profile` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `phone` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `location_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `latitude` decimal(9,6) DEFAULT NULL,
  `longitude` decimal(9,6) DEFAULT NULL,
  `user_id` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`),
  CONSTRAINT `farmer_profile_user_id_eb80507c_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `farmer_profile`
--

LOCK TABLES `farmer_profile` WRITE;
/*!40000 ALTER TABLE `farmer_profile` DISABLE KEYS */;
/*!40000 ALTER TABLE `farmer_profile` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `fertilizer_application`
--

DROP TABLE IF EXISTS `fertilizer_application`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fertilizer_application` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `due_date` date NOT NULL,
  `recommended_kg` decimal(10,4) DEFAULT NULL,
  `status` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `applied_date` date DEFAULT NULL,
  `applied_kg` decimal(10,4) DEFAULT NULL,
  `notes` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `confirmed_by_id` int DEFAULT NULL,
  `fertilizer_rule_id` bigint DEFAULT NULL,
  `field_id` bigint NOT NULL,
  `fertilizer_name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_fert_app_per_due_date` (`field_id`,`fertilizer_rule_id`,`due_date`),
  KEY `fertilizer_application_confirmed_by_id_7bddc34e_fk_auth_user_id` (`confirmed_by_id`),
  KEY `fertilizer_applicati_fertilizer_rule_id_ff95aaf9_fk_fertilize` (`fertilizer_rule_id`),
  CONSTRAINT `fertilizer_applicati_fertilizer_rule_id_ff95aaf9_fk_fertilize` FOREIGN KEY (`fertilizer_rule_id`) REFERENCES `fertilizer_rule` (`id`),
  CONSTRAINT `fertilizer_application_confirmed_by_id_7bddc34e_fk_auth_user_id` FOREIGN KEY (`confirmed_by_id`) REFERENCES `auth_user` (`id`),
  CONSTRAINT `fertilizer_application_field_id_87f09765_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `fertilizer_application`
--

LOCK TABLES `fertilizer_application` WRITE;
/*!40000 ALTER TABLE `fertilizer_application` DISABLE KEYS */;
/*!40000 ALTER TABLE `fertilizer_application` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `fertilizer_rule`
--

DROP TABLE IF EXISTS `fertilizer_rule`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fertilizer_rule` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `soil_fertility` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fertilizer_name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rate_kg_per_ha` decimal(7,1) NOT NULL,
  `apply_on_day` smallint unsigned NOT NULL,
  `instructions` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `source` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `growth_stage_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fertilizer_rule_growth_stage_id_1d15b23c_fk_growth_stage_id` (`growth_stage_id`),
  CONSTRAINT `fertilizer_rule_growth_stage_id_1d15b23c_fk_growth_stage_id` FOREIGN KEY (`growth_stage_id`) REFERENCES `growth_stage` (`id`),
  CONSTRAINT `fertilizer_rule_chk_1` CHECK ((`apply_on_day` >= 0))
) ENGINE=InnoDB AUTO_INCREMENT=45 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `fertilizer_rule`
--

LOCK TABLES `fertilizer_rule` WRITE;
/*!40000 ALTER TABLE `fertilizer_rule` DISABLE KEYS */;
INSERT INTO `fertilizer_rule` VALUES (1,'high','DAP (18-46-0)',130.4,0,'Before sowing: broadcast and mix into the soil together with the SOP and the first urea dose. Supplies 60.0 kg P2O5 and 23.5 kg N per ha.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(2,'high','SOP (potassium sulphate, 0-0-50)',120.0,0,'Before sowing, with the DAP. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(3,'high','Urea (46% N)',30.5,0,'Before sowing: first half of the nitrogen (37.5 kg N/ha) minus the N already in the DAP.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(4,'high','Urea (46% N)',81.5,25,'Second half of the nitrogen (37.5 kg N/ha), top-dressed with the first or second irrigation. On light (sandy) soils FAO 2004 advises splitting the nitrogen into three doses; the Punjab Agriculture Department advises 2-3 equal doses.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',3),(5,'medium','DAP (18-46-0)',184.8,0,'Before sowing: broadcast and mix into the soil together with the SOP and the first urea dose. Supplies 85.0 kg P2O5 and 33.3 kg N per ha.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(6,'medium','SOP (potassium sulphate, 0-0-50)',120.0,0,'Before sowing, with the DAP. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(7,'medium','Urea (46% N)',55.4,0,'Before sowing: first half of the nitrogen (58.8 kg N/ha) minus the N already in the DAP.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(8,'medium','Urea (46% N)',127.7,25,'Second half of the nitrogen (58.8 kg N/ha), top-dressed with the first or second irrigation. On light (sandy) soils FAO 2004 advises splitting the nitrogen into three doses; the Punjab Agriculture Department advises 2-3 equal doses.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',3),(9,'low','DAP (18-46-0)',239.1,0,'Before sowing: broadcast and mix into the soil together with the SOP and the first urea dose. Supplies 110.0 kg P2O5 and 43.0 kg N per ha.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(10,'low','SOP (potassium sulphate, 0-0-50)',120.0,0,'Before sowing, with the DAP. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(11,'low','Urea (46% N)',80.3,0,'Before sowing: first half of the nitrogen (80.0 kg N/ha) minus the N already in the DAP.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',1),(12,'low','Urea (46% N)',173.9,25,'Second half of the nitrogen (80.0 kg N/ha), top-dressed with the first or second irrigation. On light (sandy) soils FAO 2004 advises splitting the nitrogen into three doses; the Punjab Agriculture Department advises 2-3 equal doses.','FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',3),(13,'high','DAP (18-46-0)',145.7,0,'Before transplanting: work into the puddled soil with the SOP and first urea dose. Supplies 67.0 kg P2O5 and 26.2 kg N per ha.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(14,'high','SOP (potassium sulphate, 0-0-50)',120.0,0,'Before transplanting, with the DAP. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(15,'high','Urea (46% N)',24.5,0,'Before transplanting: first half of the nitrogen (37.5 kg N/ha) minus the N already in the DAP. Work into the mud, not into standing water.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(16,'high','Urea (46% N)',81.5,35,'At panicle initiation (35-40 days after transplanting): second half of the nitrogen (37.5 kg N/ha). Apply on dry soil, then flood-irrigate.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',11),(17,'medium','DAP (18-46-0)',145.7,0,'Before transplanting: work into the puddled soil with the SOP and first urea dose. Supplies 67.0 kg P2O5 and 26.2 kg N per ha.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(18,'medium','SOP (potassium sulphate, 0-0-50)',120.0,0,'Before transplanting, with the DAP. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(19,'medium','Urea (46% N)',70.7,0,'Before transplanting: first half of the nitrogen (58.8 kg N/ha) minus the N already in the DAP. Work into the mud, not into standing water.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(20,'medium','Urea (46% N)',127.7,35,'At panicle initiation (35-40 days after transplanting): second half of the nitrogen (58.8 kg N/ha). Apply on dry soil, then flood-irrigate.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',11),(21,'low','DAP (18-46-0)',145.7,0,'Before transplanting: work into the puddled soil with the SOP and first urea dose. Supplies 67.0 kg P2O5 and 26.2 kg N per ha.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(22,'low','SOP (potassium sulphate, 0-0-50)',120.0,0,'Before transplanting, with the DAP. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(23,'low','Urea (46% N)',116.9,0,'Before transplanting: first half of the nitrogen (80.0 kg N/ha) minus the N already in the DAP. Work into the mud, not into standing water.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',10),(24,'low','Urea (46% N)',173.9,35,'At panicle initiation (35-40 days after transplanting): second half of the nitrogen (80.0 kg N/ha). Apply on dry soil, then flood-irrigate.','FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',11),(25,'any','DAP (18-46-0)',247.1,0,'At sowing: 2 bags per acre (medium-fertile land). Adjust after a soil test.','Punjab Agriculture Department advice for spring maize, medium-fertile land (Business Recorder, 30 Jan 2010): 2 bags DAP + 2 bags potassium sulphate at sowing; 1 bag urea at about 1 foot; 1 bag at 2.5-3 feet; 1.5 bags at flowering. https://fp.brecorder.com/2010/01/201001301014055 Converted: 1 bag = 50 kg, 1 kg/acre = 2.47105 kg/ha. Day numbers for the urea doses are approximate; the crop height is the real cue.',14),(26,'any','SOP (potassium sulphate, 0-0-50)',247.1,0,'At sowing: 2 bags per acre (medium-fertile land).','Punjab Agriculture Department advice for spring maize, medium-fertile land (Business Recorder, 30 Jan 2010): 2 bags DAP + 2 bags potassium sulphate at sowing; 1 bag urea at about 1 foot; 1 bag at 2.5-3 feet; 1.5 bags at flowering. https://fp.brecorder.com/2010/01/201001301014055 Converted: 1 bag = 50 kg, 1 kg/acre = 2.47105 kg/ha. Day numbers for the urea doses are approximate; the crop height is the real cue.',14),(27,'any','Urea (46% N)',123.6,25,'When the crop is about 1 foot tall: 1 bag per acre.','Punjab Agriculture Department advice for spring maize, medium-fertile land (Business Recorder, 30 Jan 2010): 2 bags DAP + 2 bags potassium sulphate at sowing; 1 bag urea at about 1 foot; 1 bag at 2.5-3 feet; 1.5 bags at flowering. https://fp.brecorder.com/2010/01/201001301014055 Converted: 1 bag = 50 kg, 1 kg/acre = 2.47105 kg/ha. Day numbers for the urea doses are approximate; the crop height is the real cue.',15),(28,'any','Urea (46% N)',123.6,45,'When the crop is about 2.5-3 feet tall: 1 bag per acre.','Punjab Agriculture Department advice for spring maize, medium-fertile land (Business Recorder, 30 Jan 2010): 2 bags DAP + 2 bags potassium sulphate at sowing; 1 bag urea at about 1 foot; 1 bag at 2.5-3 feet; 1.5 bags at flowering. https://fp.brecorder.com/2010/01/201001301014055 Converted: 1 bag = 50 kg, 1 kg/acre = 2.47105 kg/ha. Day numbers for the urea doses are approximate; the crop height is the real cue.',15),(29,'any','Urea (46% N)',185.3,65,'At flowering (tasseling): 1.5 bags per acre.','Punjab Agriculture Department advice for spring maize, medium-fertile land (Business Recorder, 30 Jan 2010): 2 bags DAP + 2 bags potassium sulphate at sowing; 1 bag urea at about 1 foot; 1 bag at 2.5-3 feet; 1.5 bags at flowering. https://fp.brecorder.com/2010/01/201001301014055 Converted: 1 bag = 50 kg, 1 kg/acre = 2.47105 kg/ha. Day numbers for the urea doses are approximate; the crop height is the real cue.',16),(30,'high','DAP (18-46-0)',130.4,0,'At planting, in the furrows below the setts. Supplies 60.0 kg P2O5 and 23.5 kg N per ha.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(31,'high','SOP (potassium sulphate, 0-0-50)',120.0,0,'At planting, in the furrows below the setts. Supplies 60.0 kg K2O per ha.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(32,'high','Urea (46% N)',72.1,0,'At planting: first third of the nitrogen (56.7 kg N/ha) minus the N already in the DAP.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(33,'high','Urea (46% N)',123.2,30,'In April: second third of the nitrogen (56.7 kg N/ha).','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(34,'high','Urea (46% N)',123.2,60,'In May: last third of the nitrogen (56.7 kg N/ha).','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',19),(35,'medium','DAP (18-46-0)',184.8,0,'At planting, in the furrows below the setts. Supplies 85.0 kg P2O5 and 33.3 kg N per ha.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(36,'medium','SOP (potassium sulphate, 0-0-50)',180.0,0,'At planting, in the furrows below the setts. Supplies 90.0 kg K2O per ha.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(37,'medium','Urea (46% N)',87.1,0,'At planting: first third of the nitrogen (73.3 kg N/ha) minus the N already in the DAP.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(38,'medium','Urea (46% N)',159.4,30,'In April: second third of the nitrogen (73.3 kg N/ha).','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(39,'medium','Urea (46% N)',159.4,60,'In May: last third of the nitrogen (73.3 kg N/ha).','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',19),(40,'low','DAP (18-46-0)',239.1,0,'At planting, in the furrows below the setts. Supplies 110.0 kg P2O5 and 43.0 kg N per ha.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(41,'low','SOP (potassium sulphate, 0-0-50)',240.0,0,'At planting, in the furrows below the setts. Supplies 120.0 kg K2O per ha.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(42,'low','Urea (46% N)',102.1,0,'At planting: first third of the nitrogen (90.0 kg N/ha) minus the N already in the DAP.','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(43,'low','Urea (46% N)',195.7,30,'In April: second third of the nitrogen (90.0 kg N/ha).','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',18),(44,'low','Urea (46% N)',195.7,60,'In May: last third of the nitrogen (90.0 kg N/ha).','FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project\'s interpolation). Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O.',19);
/*!40000 ALTER TABLE `fertilizer_rule` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `field`
--

DROP TABLE IF EXISTS `field`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `field` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `planting_date` date NOT NULL,
  `area_m2` decimal(10,2) NOT NULL,
  `soil_type` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL,
  `soil_fertility` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `channel` smallint unsigned DEFAULT NULL,
  `soil_raw_dry` smallint unsigned DEFAULT NULL,
  `soil_raw_wet` smallint unsigned DEFAULT NULL,
  `pump_flow_ml_s` decimal(6,2) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `crop_id` bigint NOT NULL,
  `device_id` bigint DEFAULT NULL,
  `owner_id` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_device_channel` (`device_id`,`channel`),
  KEY `field_crop_id_2b295486_fk_crop_id` (`crop_id`),
  KEY `field_owner_id_282fc3a7_fk_auth_user_id` (`owner_id`),
  CONSTRAINT `field_crop_id_2b295486_fk_crop_id` FOREIGN KEY (`crop_id`) REFERENCES `crop` (`id`),
  CONSTRAINT `field_device_id_e69f24c1_fk_device_id` FOREIGN KEY (`device_id`) REFERENCES `device` (`id`),
  CONSTRAINT `field_owner_id_282fc3a7_fk_auth_user_id` FOREIGN KEY (`owner_id`) REFERENCES `auth_user` (`id`),
  CONSTRAINT `field_channel_1_to_3` CHECK (((`channel` is null) or ((`channel` >= 1) and (`channel` <= 3)))),
  CONSTRAINT `field_chk_1` CHECK ((`channel` >= 0)),
  CONSTRAINT `field_chk_2` CHECK ((`soil_raw_dry` >= 0)),
  CONSTRAINT `field_chk_3` CHECK ((`soil_raw_wet` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `field`
--

LOCK TABLES `field` WRITE;
/*!40000 ALTER TABLE `field` DISABLE KEYS */;
/*!40000 ALTER TABLE `field` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `growth_stage`
--

DROP TABLE IF EXISTS `growth_stage`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `growth_stage` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `stage_order` smallint unsigned NOT NULL,
  `start_day` smallint unsigned NOT NULL,
  `end_day` smallint unsigned NOT NULL,
  `source` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `crop_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_stage_order_per_crop` (`crop_id`,`stage_order`),
  CONSTRAINT `growth_stage_crop_id_81b040ad_fk_crop_id` FOREIGN KEY (`crop_id`) REFERENCES `crop` (`id`),
  CONSTRAINT `growth_stage_chk_1` CHECK ((`stage_order` >= 0)),
  CONSTRAINT `growth_stage_chk_2` CHECK ((`start_day` >= 0)),
  CONSTRAINT `growth_stage_chk_3` CHECK ((`end_day` >= 0)),
  CONSTRAINT `stage_end_after_start` CHECK ((`end_day` >= `start_day`))
) ENGINE=InnoDB AUTO_INCREMENT=22 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `growth_stage`
--

LOCK TABLES `growth_stage` WRITE;
/*!40000 ALTER TABLE `growth_stage` DISABLE KEYS */;
INSERT INTO `growth_stage` VALUES (1,'Germination and emergence',1,0,15,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(2,'Third leaf',2,16,24,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(3,'Tillering',3,25,59,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(4,'Shooting (stem elongation)',4,60,94,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(5,'Heading',5,95,103,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(6,'Flowering',6,104,117,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(7,'Milk maturity',7,118,134,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(8,'Wax maturity',8,135,143,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(9,'Full maturity',9,144,149,'Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf',1),(10,'Initial (establishment)',1,0,22,'Total 115 days after transplanting: Agriculture Department Punjab - Rice Research Institute Kala Shah Kaku variety list: Super Basmati, sowing 1-25 June, maturity 115 days. https://agripunjab.punjab.gov.pk/node/9621 | Split in FAO-56 rice proportions 30:30:60:30 -> 23/23/46/23 days: FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm | Panicle initiation 35-40 days after transplanting (inside the development stage): FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm',2),(11,'Development (tillering to panicle initiation)',2,23,45,'Total 115 days after transplanting: Agriculture Department Punjab - Rice Research Institute Kala Shah Kaku variety list: Super Basmati, sowing 1-25 June, maturity 115 days. https://agripunjab.punjab.gov.pk/node/9621 | Split in FAO-56 rice proportions 30:30:60:30 -> 23/23/46/23 days: FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm | Panicle initiation 35-40 days after transplanting (inside the development stage): FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm',2),(12,'Mid-season (booting, flowering, grain filling)',3,46,91,'Total 115 days after transplanting: Agriculture Department Punjab - Rice Research Institute Kala Shah Kaku variety list: Super Basmati, sowing 1-25 June, maturity 115 days. https://agripunjab.punjab.gov.pk/node/9621 | Split in FAO-56 rice proportions 30:30:60:30 -> 23/23/46/23 days: FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm | Panicle initiation 35-40 days after transplanting (inside the development stage): FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm',2),(13,'Late season (ripening)',4,92,114,'Total 115 days after transplanting: Agriculture Department Punjab - Rice Research Institute Kala Shah Kaku variety list: Super Basmati, sowing 1-25 June, maturity 115 days. https://agripunjab.punjab.gov.pk/node/9621 | Split in FAO-56 rice proportions 30:30:60:30 -> 23/23/46/23 days: FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm | Panicle initiation 35-40 days after transplanting (inside the development stage): FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm',2),(14,'Initial (emergence and early growth)',1,0,24,'FAO-56 Table 11, maize (grain), planted Dec/Jan, arid climate: 25/40/45/30 days. FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm',3),(15,'Development (vegetative growth)',2,25,64,'FAO-56 Table 11, maize (grain), planted Dec/Jan, arid climate: 25/40/45/30 days. FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm',3),(16,'Mid-season (tasseling, silking, grain filling)',3,65,109,'FAO-56 Table 11, maize (grain), planted Dec/Jan, arid climate: 25/40/45/30 days. FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm',3),(17,'Late season (maturity)',4,110,139,'FAO-56 Table 11, maize (grain), planted Dec/Jan, arid climate: 25/40/45/30 days. FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm',3),(18,'Germination and establishment',1,0,44,'Technology Times (Pakistan), sugarcane growth phases: germination to 30-35 days, tillering 45-120, grand growth 120-270, maturity and ripening 270-360 days after planting. https://technologytimes.pk/?p=37498 | Days 36-44 (between end of germination and start of tillering) are kept in the first stage.',4),(19,'Tillering',2,45,119,'Technology Times (Pakistan), sugarcane growth phases: germination to 30-35 days, tillering 45-120, grand growth 120-270, maturity and ripening 270-360 days after planting. https://technologytimes.pk/?p=37498 | Days 36-44 (between end of germination and start of tillering) are kept in the first stage.',4),(20,'Grand growth',3,120,269,'Technology Times (Pakistan), sugarcane growth phases: germination to 30-35 days, tillering 45-120, grand growth 120-270, maturity and ripening 270-360 days after planting. https://technologytimes.pk/?p=37498 | Days 36-44 (between end of germination and start of tillering) are kept in the first stage.',4),(21,'Maturity and ripening',4,270,359,'Technology Times (Pakistan), sugarcane growth phases: germination to 30-35 days, tillering 45-120, grand growth 120-270, maturity and ripening 270-360 days after planting. https://technologytimes.pk/?p=37498 | Days 36-44 (between end of germination and start of tillering) are kept in the first stage.',4);
/*!40000 ALTER TABLE `growth_stage` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `irrigation_command`
--

DROP TABLE IF EXISTS `irrigation_command`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `irrigation_command` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `source` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `action` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `duration_s` int unsigned DEFAULT NULL,
  `status` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `sent_at` datetime(6) DEFAULT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `field_id` bigint NOT NULL,
  `requested_by_id` int DEFAULT NULL,
  `decision_id` bigint DEFAULT NULL,
  `reason` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  KEY `irrigation_command_field_id_e997860c_fk_field_id` (`field_id`),
  KEY `irrigation_command_requested_by_id_f2156a17_fk_auth_user_id` (`requested_by_id`),
  KEY `irrigation_command_decision_id_77cebce4_fk_irrigatio` (`decision_id`),
  KEY `irrigation_command_status_c81f83cd` (`status`),
  CONSTRAINT `irrigation_command_decision_id_77cebce4_fk_irrigatio` FOREIGN KEY (`decision_id`) REFERENCES `irrigation_decision` (`id`),
  CONSTRAINT `irrigation_command_field_id_e997860c_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`),
  CONSTRAINT `irrigation_command_requested_by_id_f2156a17_fk_auth_user_id` FOREIGN KEY (`requested_by_id`) REFERENCES `auth_user` (`id`),
  CONSTRAINT `irrigation_command_chk_1` CHECK ((`duration_s` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `irrigation_command`
--

LOCK TABLES `irrigation_command` WRITE;
/*!40000 ALTER TABLE `irrigation_command` DISABLE KEYS */;
/*!40000 ALTER TABLE `irrigation_command` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `irrigation_decision`
--

DROP TABLE IF EXISTS `irrigation_decision`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `irrigation_decision` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `decided_at` datetime(6) NOT NULL,
  `trigger_type` varchar(15) COLLATE utf8mb4_unicode_ci NOT NULL,
  `moisture_pct` double DEFAULT NULL,
  `reservoir_level_pct` double DEFAULT NULL,
  `forecast_rain_mm` double DEFAULT NULL,
  `outcome` varchar(15) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reason` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `water_planned_l` decimal(8,2) DEFAULT NULL,
  `field_id` bigint NOT NULL,
  `growth_stage_id` bigint DEFAULT NULL,
  `params` json NOT NULL DEFAULT (_utf8mb4'{}'),
  PRIMARY KEY (`id`),
  KEY `idx_decision_field_time` (`field_id`,`decided_at`),
  KEY `irrigation_decision_growth_stage_id_62e655bb_fk_growth_stage_id` (`growth_stage_id`),
  CONSTRAINT `irrigation_decision_field_id_1736158c_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`),
  CONSTRAINT `irrigation_decision_growth_stage_id_62e655bb_fk_growth_stage_id` FOREIGN KEY (`growth_stage_id`) REFERENCES `growth_stage` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `irrigation_decision`
--

LOCK TABLES `irrigation_decision` WRITE;
/*!40000 ALTER TABLE `irrigation_decision` DISABLE KEYS */;
/*!40000 ALTER TABLE `irrigation_decision` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `irrigation_event`
--

DROP TABLE IF EXISTS `irrigation_event`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `irrigation_event` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `source` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `started_at` datetime(6) NOT NULL,
  `ended_at` datetime(6) DEFAULT NULL,
  `duration_s` int unsigned DEFAULT NULL,
  `water_l` decimal(8,2) DEFAULT NULL,
  `result` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `command_id` bigint DEFAULT NULL,
  `field_id` bigint NOT NULL,
  `stop_reason` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `command_id` (`command_id`),
  KEY `irrigation_event_field_id_0832c274_fk_field_id` (`field_id`),
  CONSTRAINT `irrigation_event_command_id_a3851ce1_fk_irrigation_command_id` FOREIGN KEY (`command_id`) REFERENCES `irrigation_command` (`id`),
  CONSTRAINT `irrigation_event_field_id_0832c274_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`),
  CONSTRAINT `irrigation_event_chk_1` CHECK ((`duration_s` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `irrigation_event`
--

LOCK TABLES `irrigation_event` WRITE;
/*!40000 ALTER TABLE `irrigation_event` DISABLE KEYS */;
/*!40000 ALTER TABLE `irrigation_event` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `irrigation_rule`
--

DROP TABLE IF EXISTS `irrigation_rule`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `irrigation_rule` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `irrigation_allowed` tinyint(1) NOT NULL,
  `moisture_trigger_pct` decimal(5,1) NOT NULL,
  `moisture_min_pct` decimal(5,1) NOT NULL,
  `moisture_target_pct` decimal(5,1) NOT NULL,
  `interval_days` smallint unsigned DEFAULT NULL,
  `water_mm` decimal(6,1) NOT NULL,
  `source` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `growth_stage_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `growth_stage_id` (`growth_stage_id`),
  CONSTRAINT `irrigation_rule_growth_stage_id_398a3d69_fk_growth_stage_id` FOREIGN KEY (`growth_stage_id`) REFERENCES `growth_stage` (`id`),
  CONSTRAINT `irrigation_rule_chk_1` CHECK ((`interval_days` >= 0)),
  CONSTRAINT `rule_min_le_trigger_le_target` CHECK (((`moisture_min_pct` <= `moisture_trigger_pct`) and (`moisture_trigger_pct` <= `moisture_target_pct`)))
) ENGINE=InnoDB AUTO_INCREMENT=22 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `irrigation_rule`
--

LOCK TABLES `irrigation_rule` WRITE;
/*!40000 ALTER TABLE `irrigation_rule` DISABLE KEYS */;
INSERT INTO `irrigation_rule` VALUES (1,1,45.0,35.0,85.0,NULL,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470 No calendar irrigation before tillering (first water is due 20-25 days after sowing); soil moisture still protects the seedlings.',1),(2,1,45.0,35.0,85.0,NULL,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470 No calendar irrigation before tillering (first water is due 20-25 days after sowing); soil moisture still protects the seedlings.',2),(3,1,45.0,35.0,85.0,35,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470',3),(4,1,45.0,35.0,85.0,40,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470',4),(5,1,45.0,35.0,85.0,12,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470',5),(6,1,45.0,35.0,85.0,12,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470',6),(7,1,45.0,35.0,85.0,12,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470',7),(8,0,45.0,35.0,85.0,NULL,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470 No irrigation from wax maturity on: the PMD 2022-23 crop had its last irrigation on day 117 and the Punjab schedule ends by day 125-130.',8),(9,0,45.0,35.0,85.0,NULL,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for wheat (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (wheat, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm | Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: \'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)\', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf) and Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470 No irrigation from wax maturity on: the PMD 2022-23 crop had its last irrigation on day 117 and the Punjab schedule ends by day 125-130.',9),(10,1,80.0,70.0,95.0,NULL,50.0,'Trigger = 100 - 100 x p, with p = 0.2 for rice (FAO-56 footnote: 0.20 of saturation) (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 50 mm = about 2 inches of standing water: Agriculture Department advisory (APP, 10 Jul 2026): transplant into 1-1.5 inch standing water, keep about 2 inches in the first week and not more than 3 inches. https://www.app.com.pk/?p=1242959 No calendar interval: rice is kept near saturation, so soil moisture decides.',10),(11,1,80.0,70.0,95.0,NULL,50.0,'Trigger = 100 - 100 x p, with p = 0.2 for rice (FAO-56 footnote: 0.20 of saturation) (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 50 mm = about 2 inches of standing water: Agriculture Department advisory (APP, 10 Jul 2026): transplant into 1-1.5 inch standing water, keep about 2 inches in the first week and not more than 3 inches. https://www.app.com.pk/?p=1242959 No calendar interval: rice is kept near saturation, so soil moisture decides.',11),(12,1,80.0,70.0,95.0,NULL,50.0,'Trigger = 100 - 100 x p, with p = 0.2 for rice (FAO-56 footnote: 0.20 of saturation) (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 50 mm = about 2 inches of standing water: Agriculture Department advisory (APP, 10 Jul 2026): transplant into 1-1.5 inch standing water, keep about 2 inches in the first week and not more than 3 inches. https://www.app.com.pk/?p=1242959 No calendar interval: rice is kept near saturation, so soil moisture decides.',12),(13,1,80.0,70.0,95.0,NULL,50.0,'Trigger = 100 - 100 x p, with p = 0.2 for rice (FAO-56 footnote: 0.20 of saturation) (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 50 mm = about 2 inches of standing water: Agriculture Department advisory (APP, 10 Jul 2026): transplant into 1-1.5 inch standing water, keep about 2 inches in the first week and not more than 3 inches. https://www.app.com.pk/?p=1242959 No calendar interval: rice is kept near saturation, so soil moisture decides.',13),(14,1,45.0,35.0,85.0,NULL,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for maize (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (maize, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm No calendar irrigation in the initial stage: first irrigation 3-4 weeks after sowing (Agriculture Department Sindh, crop irrigation guidance: maize needs 6-8 irrigations, the first 3-4 weeks after sowing; sugarcane needs 30-33 irrigations, every 15 days in winter and weekly in summer. https://agri.sindh.gov.pk/irrigation).',14),(15,1,45.0,35.0,85.0,12,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for maize (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (maize, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm Interval 12 days = middle of the 10-15 day interval in Dawn, \'Maize: cereal with a variety of uses\' (12 Mar 2007): irrigation every 10-15 days, 6-9 irrigations in all; spring maize sown 1st week Feb to 1st week Mar. https://www.dawn.com/news/236949',15),(16,1,45.0,35.0,85.0,12,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for maize (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (maize, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm Interval 12 days = middle of the 10-15 day interval in Dawn, \'Maize: cereal with a variety of uses\' (12 Mar 2007): irrigation every 10-15 days, 6-9 irrigations in all; spring maize sown 1st week Feb to 1st week Mar. https://www.dawn.com/news/236949',16),(17,1,45.0,35.0,85.0,NULL,85.0,'Trigger = 100 - 100 x p, with p = 0.55 for maize (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 85 mm = p 0.55 x 155 mm/m (loam) x 1.0 m root depth (maize, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm No calendar irrigation in the late season (prototype choice); soil moisture decides.',17),(18,1,35.0,25.0,85.0,15,121.0,'Trigger = 100 - 100 x p, with p = 0.65 for sugarcane (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 121 mm = p 0.65 x 155 mm/m (loam) x 1.2 m root depth (sugarcane, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm Interval from Agriculture Department Sindh, crop irrigation guidance: maize needs 6-8 irrigations, the first 3-4 weeks after sowing; sugarcane needs 30-33 irrigations, every 15 days in winter and weekly in summer. https://agri.sindh.gov.pk/irrigation Stage-to-season mapping assumes spring planting (Feb-Mar): germination in the cooler months (15 days), tillering and grand growth in summer (7 days), maturity in winter (15 days).',18),(19,1,35.0,25.0,85.0,7,121.0,'Trigger = 100 - 100 x p, with p = 0.65 for sugarcane (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 121 mm = p 0.65 x 155 mm/m (loam) x 1.2 m root depth (sugarcane, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm Interval from Agriculture Department Sindh, crop irrigation guidance: maize needs 6-8 irrigations, the first 3-4 weeks after sowing; sugarcane needs 30-33 irrigations, every 15 days in winter and weekly in summer. https://agri.sindh.gov.pk/irrigation Stage-to-season mapping assumes spring planting (Feb-Mar): germination in the cooler months (15 days), tillering and grand growth in summer (7 days), maturity in winter (15 days).',19),(20,1,35.0,25.0,85.0,7,121.0,'Trigger = 100 - 100 x p, with p = 0.65 for sugarcane (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 121 mm = p 0.65 x 155 mm/m (loam) x 1.2 m root depth (sugarcane, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm Interval from Agriculture Department Sindh, crop irrigation guidance: maize needs 6-8 irrigations, the first 3-4 weeks after sowing; sugarcane needs 30-33 irrigations, every 15 days in winter and weekly in summer. https://agri.sindh.gov.pk/irrigation Stage-to-season mapping assumes spring planting (Feb-Mar): germination in the cooler months (15 days), tillering and grand growth in summer (7 days), maturity in winter (15 days).',20),(21,1,35.0,25.0,85.0,15,121.0,'Trigger = 100 - 100 x p, with p = 0.65 for sugarcane (FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm); the calibrated moisture % is treated as an approximation of available soil water. Minimum and target % are prototype defaults. Water 121 mm = p 0.65 x 155 mm/m (loam) x 1.2 m root depth (sugarcane, lower end of FAO-56 Table 22 range); FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm Interval from Agriculture Department Sindh, crop irrigation guidance: maize needs 6-8 irrigations, the first 3-4 weeks after sowing; sugarcane needs 30-33 irrigations, every 15 days in winter and weekly in summer. https://agri.sindh.gov.pk/irrigation Stage-to-season mapping assumes spring planting (Feb-Mar): germination in the cooler months (15 days), tillering and grand growth in summer (7 days), maturity in winter (15 days).',21);
/*!40000 ALTER TABLE `irrigation_rule` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `irrigation_schedule`
--

DROP TABLE IF EXISTS `irrigation_schedule`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `irrigation_schedule` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `next_due_at` datetime(6) DEFAULT NULL,
  `postponed_until` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `field_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `field_id` (`field_id`),
  CONSTRAINT `irrigation_schedule_field_id_e1c3abad_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `irrigation_schedule`
--

LOCK TABLES `irrigation_schedule` WRITE;
/*!40000 ALTER TABLE `irrigation_schedule` DISABLE KEYS */;
/*!40000 ALTER TABLE `irrigation_schedule` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `notification`
--

DROP TABLE IF EXISTS `notification`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notification` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `type` varchar(25) COLLATE utf8mb4_unicode_ci NOT NULL,
  `severity` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `is_read` tinyint(1) NOT NULL,
  `field_id` bigint DEFAULT NULL,
  `user_id` int NOT NULL,
  `params` json NOT NULL DEFAULT (_utf8mb4'{}'),
  PRIMARY KEY (`id`),
  KEY `idx_notif_user_read_time` (`user_id`,`is_read`,`created_at`),
  KEY `notification_field_id_25bc811f_fk_field_id` (`field_id`),
  CONSTRAINT `notification_field_id_25bc811f_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`),
  CONSTRAINT `notification_user_id_1002fc38_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `notification`
--

LOCK TABLES `notification` WRITE;
/*!40000 ALTER TABLE `notification` DISABLE KEYS */;
/*!40000 ALTER TABLE `notification` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `sensor_reading`
--

DROP TABLE IF EXISTS `sensor_reading`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sensor_reading` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `recorded_at` datetime(6) NOT NULL,
  `temperature_c` double DEFAULT NULL,
  `humidity_pct` double DEFAULT NULL,
  `reservoir_distance_cm` double DEFAULT NULL,
  `reservoir_level_pct` double DEFAULT NULL,
  `device_id` bigint NOT NULL,
  `light_lux` double DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_reading_device_time` (`device_id`,`recorded_at`),
  KEY `sensor_reading_recorded_at_d8149f62` (`recorded_at`),
  CONSTRAINT `sensor_reading_device_id_57b4381c_fk_device_id` FOREIGN KEY (`device_id`) REFERENCES `device` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `sensor_reading`
--

LOCK TABLES `sensor_reading` WRITE;
/*!40000 ALTER TABLE `sensor_reading` DISABLE KEYS */;
/*!40000 ALTER TABLE `sensor_reading` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `soil_reading`
--

DROP TABLE IF EXISTS `soil_reading`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `soil_reading` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `channel` smallint unsigned NOT NULL,
  `raw_value` smallint unsigned NOT NULL,
  `moisture_pct` double DEFAULT NULL,
  `is_valid` tinyint(1) NOT NULL,
  `field_id` bigint DEFAULT NULL,
  `sensor_reading_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_soil_field_reading` (`field_id`,`sensor_reading_id`),
  KEY `soil_reading_sensor_reading_id_5cd29e97_fk_sensor_reading_id` (`sensor_reading_id`),
  CONSTRAINT `soil_reading_field_id_daf1bcf8_fk_field_id` FOREIGN KEY (`field_id`) REFERENCES `field` (`id`),
  CONSTRAINT `soil_reading_sensor_reading_id_5cd29e97_fk_sensor_reading_id` FOREIGN KEY (`sensor_reading_id`) REFERENCES `sensor_reading` (`id`),
  CONSTRAINT `soil_reading_chk_1` CHECK ((`channel` >= 0)),
  CONSTRAINT `soil_reading_chk_2` CHECK ((`raw_value` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `soil_reading`
--

LOCK TABLES `soil_reading` WRITE;
/*!40000 ALTER TABLE `soil_reading` DISABLE KEYS */;
/*!40000 ALTER TABLE `soil_reading` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `system_setting`
--

DROP TABLE IF EXISTS `system_setting`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `system_setting` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `value` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=17 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `system_setting`
--

LOCK TABLES `system_setting` WRITE;
/*!40000 ALTER TABLE `system_setting` DISABLE KEYS */;
INSERT INTO `system_setting` VALUES (1,'significant_rain_mm','10','Forecast rain (mm) in the look-ahead window at or above which irrigation may be postponed, if soil moisture is still above the stage minimum. Prototype default.'),(2,'rain_forecast_hours','24','How many hours of forecast are checked for rain.'),(3,'postpone_hours','24','How long a postponed irrigation waits before the field is evaluated again.'),(4,'reading_interval_s','60','How often (seconds) the ESP32 sends readings and asks for commands.'),(5,'device_offline_after_s','300','A device is shown as offline if nothing is received for this many seconds.'),(6,'max_pump_run_s','300','Safety limit: longest single pump run in seconds.'),(7,'sensor_margin_raw','200','A soil reading this far outside the field\'s dry/wet calibration values is marked invalid.'),(8,'weather_refresh_min','60','How often (minutes) weather data is refreshed.'),(9,'fertilizer_reminder_days_before','2','How many days before the due date a fertilizer reminder is raised.'),(10,'default_soil_raw_dry','3960','Soil sensor raw value in dry air, used until a field has its own calibration (bench test of this project\'s sensors: about 3960).'),(11,'default_soil_raw_wet','1500','Soil sensor raw value in water, used until a field has its own calibration (bench test of this project\'s sensors: about 1500).'),(12,'sensor_stale_after_s','180','A field\'s soil reading older than this many seconds counts as missing.'),(13,'command_timeout_s','120','Extra seconds after a pump command\'s run time before it is marked failed if the device has not reported.'),(14,'decision_repeat_min','60','A \'blocked\' or \'farmer check\' decision for the same field is not repeated within this many minutes.'),(15,'notification_repeat_hours','6','The same unread alert for the same field is not raised again within this many hours.'),(16,'settle_after_watering_min','30','After a field is watered, automatic watering for it waits this many minutes so the soil sensor can show the new water (prototype default; a large field needs longer).');
/*!40000 ALTER TABLE `system_setting` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Temporary view structure for view `v_fertilizer_plan`
--

DROP TABLE IF EXISTS `v_fertilizer_plan`;
/*!50001 DROP VIEW IF EXISTS `v_fertilizer_plan`*/;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_fertilizer_plan` AS SELECT 
 1 AS `field_id`,
 1 AS `field_name`,
 1 AS `crop`,
 1 AS `soil_fertility`,
 1 AS `stage`,
 1 AS `fertilizer_rule_id`,
 1 AS `fertilizer_name`,
 1 AS `rate_kg_per_ha`,
 1 AS `due_date`,
 1 AS `recommended_kg`,
 1 AS `recommended_g`,
 1 AS `instructions`*/;
SET character_set_client = @saved_cs_client;

--
-- Temporary view structure for view `v_field_current_stage`
--

DROP TABLE IF EXISTS `v_field_current_stage`;
/*!50001 DROP VIEW IF EXISTS `v_field_current_stage`*/;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_field_current_stage` AS SELECT 
 1 AS `field_id`,
 1 AS `field_name`,
 1 AS `owner`,
 1 AS `crop`,
 1 AS `planting_date`,
 1 AS `days_since_planting`,
 1 AS `stage_order`,
 1 AS `current_stage`,
 1 AS `irrigation_allowed`,
 1 AS `moisture_trigger_pct`,
 1 AS `moisture_min_pct`,
 1 AS `moisture_target_pct`,
 1 AS `interval_days`,
 1 AS `water_mm`,
 1 AS `water_per_irrigation_l`*/;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `weather_data`
--

DROP TABLE IF EXISTS `weather_data`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `weather_data` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `kind` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `valid_for` datetime(6) NOT NULL,
  `temperature_c` double DEFAULT NULL,
  `humidity_pct` double DEFAULT NULL,
  `rain_mm` double DEFAULT NULL,
  `rain_probability_pct` double DEFAULT NULL,
  `fetched_at` datetime(6) NOT NULL,
  `source` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_weather_user_kind_time` (`user_id`,`kind`,`valid_for`),
  CONSTRAINT `weather_data_user_id_7ef757fa_fk_auth_user_id` FOREIGN KEY (`user_id`) REFERENCES `auth_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `weather_data`
--

LOCK TABLES `weather_data` WRITE;
/*!40000 ALTER TABLE `weather_data` DISABLE KEYS */;
/*!40000 ALTER TABLE `weather_data` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping routines for database 'crop_irrigation'
--

--
-- Current Database: `crop_irrigation`
--

USE `crop_irrigation`;

--
-- Final view structure for view `v_fertilizer_plan`
--

/*!50001 DROP VIEW IF EXISTS `v_fertilizer_plan`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 SQL SECURITY INVOKER */
/*!50001 VIEW `v_fertilizer_plan` AS select `f`.`id` AS `field_id`,`f`.`name` AS `field_name`,`c`.`name` AS `crop`,`f`.`soil_fertility` AS `soil_fertility`,`g`.`name` AS `stage`,`fr`.`id` AS `fertilizer_rule_id`,`fr`.`fertilizer_name` AS `fertilizer_name`,`fr`.`rate_kg_per_ha` AS `rate_kg_per_ha`,(`f`.`planting_date` + interval `fr`.`apply_on_day` day) AS `due_date`,round(((`fr`.`rate_kg_per_ha` * `f`.`area_m2`) / 10000),4) AS `recommended_kg`,round(((`fr`.`rate_kg_per_ha` * `f`.`area_m2`) / 10),1) AS `recommended_g`,`fr`.`instructions` AS `instructions` from (((`field` `f` join `crop` `c` on((`c`.`id` = `f`.`crop_id`))) join `growth_stage` `g` on((`g`.`crop_id` = `f`.`crop_id`))) join `fertilizer_rule` `fr` on(((`fr`.`growth_stage_id` = `g`.`id`) and ((`fr`.`soil_fertility` = `f`.`soil_fertility`) or (`fr`.`soil_fertility` = 'any'))))) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `v_field_current_stage`
--

/*!50001 DROP VIEW IF EXISTS `v_field_current_stage`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 SQL SECURITY INVOKER */
/*!50001 VIEW `v_field_current_stage` AS select `f`.`id` AS `field_id`,`f`.`name` AS `field_name`,`u`.`username` AS `owner`,`c`.`name` AS `crop`,`f`.`planting_date` AS `planting_date`,(to_days(curdate()) - to_days(`f`.`planting_date`)) AS `days_since_planting`,`g`.`stage_order` AS `stage_order`,`g`.`name` AS `current_stage`,`r`.`irrigation_allowed` AS `irrigation_allowed`,`r`.`moisture_trigger_pct` AS `moisture_trigger_pct`,`r`.`moisture_min_pct` AS `moisture_min_pct`,`r`.`moisture_target_pct` AS `moisture_target_pct`,`r`.`interval_days` AS `interval_days`,`r`.`water_mm` AS `water_mm`,round((`r`.`water_mm` * `f`.`area_m2`),2) AS `water_per_irrigation_l` from ((((`field` `f` join `auth_user` `u` on((`u`.`id` = `f`.`owner_id`))) join `crop` `c` on((`c`.`id` = `f`.`crop_id`))) left join `growth_stage` `g` on(((`g`.`crop_id` = `f`.`crop_id`) and ((to_days(curdate()) - to_days(`f`.`planting_date`)) between `g`.`start_day` and `g`.`end_day`)))) left join `irrigation_rule` `r` on((`r`.`growth_stage_id` = `g`.`id`))) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed

-- ---------------------------------------------------------------------
-- Application user for Django (settings.py uses these values).
-- You can change the password later with:
--   ALTER USER 'fyp_user'@'localhost' IDENTIFIED BY 'new-password';
-- (then change it for 'fyp_user'@'127.0.0.1' too, and in settings.py)
-- ---------------------------------------------------------------------
CREATE USER IF NOT EXISTS 'fyp_user'@'localhost' IDENTIFIED BY 'FypIrrigation#2026';
CREATE USER IF NOT EXISTS 'fyp_user'@'127.0.0.1' IDENTIFIED BY 'FypIrrigation#2026';
GRANT ALL PRIVILEGES ON crop_irrigation.* TO 'fyp_user'@'localhost';
GRANT ALL PRIVILEGES ON crop_irrigation.* TO 'fyp_user'@'127.0.0.1';
-- lets "python manage.py test" create its temporary test database
GRANT ALL PRIVILEGES ON test_crop_irrigation.* TO 'fyp_user'@'localhost';
GRANT ALL PRIVILEGES ON test_crop_irrigation.* TO 'fyp_user'@'127.0.0.1';
FLUSH PRIVILEGES;

-- Quick check (should list 4 crops):
SELECT name, total_days FROM crop_irrigation.crop ORDER BY name;
